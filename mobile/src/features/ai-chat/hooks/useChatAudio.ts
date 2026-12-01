import * as Speech from 'expo-speech';
import { requireOptionalNativeModule } from 'expo';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { messageInput, type Message } from '../schemas/chat';
import { speechText } from '../utils/messageText';

export function useTextToSpeech(enabled: boolean, onError: (message: string) => void) {
  const [reading, setReading] = useState<string>();
  const serial = useRef(0);
  const stop = useCallback(() => {
    serial.current++;
    setReading(undefined);
    void Speech.stop().catch(() => undefined);
  }, []);
  useEffect(() => {
    if (enabled) return stop;
  }, [enabled, stop]);

  const read = useCallback(async (message: Message) => {
    const text = speechText(message.speech_text || message.content);
    if (!enabled || !text) return;
    const task = ++serial.current;
    try {
      await Speech.stop();
      const voices = await Speech.getAvailableVoicesAsync();
      if (serial.current !== task) return;
      const voice = voices.find((item) => /^vi[-_]VN$/i.test(item.language))
        ?? voices.find((item) => /^vi(?:[-_]|$)/i.test(item.language));
      if (!voice) throw new Error();
      setReading(message.id);
      const done = () => { if (serial.current === task) setReading(undefined); };
      const words = Array.from(text);
      const safeLength = Math.max(1, Math.min(1600, Math.floor(Speech.maxSpeechInputLength / 2)));
      function speakFrom(offset: number) {
        if (serial.current !== task) return;
        const end = Math.min(words.length, offset + safeLength);
        let split = end;
        if (end < words.length) {
          while (split > offset && !/\s/.test(words[split - 1])) split--;
          if (split === offset) split = end;
        }
        Speech.speak(words.slice(offset, split).join(''), {
          language: 'vi-VN', voice: voice?.identifier,
          onDone: () => { if (split < words.length) speakFrom(split); else done(); }, onStopped: done,
          onError: () => { if (serial.current === task) { done(); onError('Không phát được giọng đọc.'); } },
        });
      }
      speakFrom(0);
    } catch {
      if (serial.current === task) {
        setReading(undefined);
        onError('Thiết bị chưa có giọng đọc tiếng Việt.');
      }
    }
  }, [enabled, onError]);
  return { reading, stop, read };
}

type Recognition = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
export function useVoiceInput(enabled: boolean, send: (text: string) => void, onError: (message: string) => void) {
  const [state, setState] = useState<'idle' | 'permission' | 'listening' | 'finishing'>('idle');
  const [interim, setInterim] = useState('');
  const attempt = useRef(0);
  const running = useRef(false);
  const cleanup = useRef<() => void>(undefined);
  const native = useRef<Recognition>(undefined);
  const available = Platform.OS !== 'web' && !!requireOptionalNativeModule('ExpoSpeechRecognition');
  const cancel = useCallback(() => {
    attempt.current++;
    running.current = false;
    cleanup.current?.();
    cleanup.current = undefined;
    native.current?.abort();
    native.current = undefined;
    setState('idle');
    setInterim('');
  }, []);
  useEffect(() => {
    if (enabled) return cancel;
  }, [enabled, cancel]);

  async function start() {
    if (!enabled || running.current) return;
    if (!available) { onError('Nhận dạng giọng nói cần bản Development Build.'); return; }
    running.current = true;
    setState('permission');
    const version = ++attempt.current;
    const current = () => version === attempt.current;
    try {
      const { ExpoSpeechRecognitionModule: module } = await import('expo-speech-recognition');
      if (!current()) return;
      if (!module.isRecognitionAvailable()) throw new Error();
      const permission = await module.requestPermissionsAsync();
      if (!current()) return;
      if (!permission.granted) { cancel(); onError('Hãy cấp quyền microphone và nhận dạng giọng nói.'); return; }

      let transcript: string | undefined;
      native.current = module;
      const listeners = [
        module.addListener('result', (event) => {
          if (!current()) return;
          const value = event.results[0]?.transcript;
          if (event.isFinal && value?.trim() && transcript === undefined) transcript = value;
          if (value) setInterim(value);
        }),
        module.addListener('error', (event) => {
          if (!current()) return;
          cancel();
          onError(event.error === 'no-speech' ? 'Không nghe thấy lời nói. Hãy thử lại.'
            : event.error === 'not-allowed' ? 'Thiết bị chưa cấp quyền nhận dạng giọng nói.'
            : 'Không nhận dạng được giọng nói. Hãy thử lại.');
        }),
        module.addListener('end', () => {
          if (!current()) return;
          native.current = undefined;
          cancel();
          const parsed = messageInput.safeParse(transcript);
          if (parsed.success) send(parsed.data);
          else onError(transcript ? 'Bản ghi lời nói quá dài.' : 'Không nghe thấy lời nói. Hãy thử lại.');
        }),
      ];
      cleanup.current = () => listeners.forEach((listener) => listener.remove());
      module.start({ lang: 'vi-VN', interimResults: true, continuous: false, recordingOptions: { persist: false } });
      setState('listening');
    } catch {
      if (!current()) return;
      cancel();
      onError('Dịch vụ nhận dạng giọng nói không khả dụng trên thiết bị.');
    }
  }
  function stop() {
    if (state === 'listening' && native.current) {
      setState('finishing');
      native.current.stop();
    }
  }
  return { available, state, interim, start, stop, cancel };
}
