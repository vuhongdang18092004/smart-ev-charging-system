import { useEffect, useState } from 'react';
import { ApiError } from '@/src/lib/api/apiError';
import { aiChat } from '../services/aiChatService';
import { streamMessage } from '../services/aiStreamService';
import { terminal, type Message } from '../schemas/chat';
import { createMessageStream } from '../utils/streamProtocol';

export function useAIStream(active: Message | undefined, enabled: boolean, finish: (message: Message) => void) {
  const [partial, setPartial] = useState<Message>();
  const [disconnected, setDisconnected] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const id = active?.id;
  useEffect(() => {
    if (!id || !enabled || !active) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wake: (() => void) | undefined;
    let latest = active;

    async function follow() {
      for (let retry = 0; !signal.aborted && retry < 5; retry++) {
        try {
          await streamMessage(id!, signal, createMessageStream(latest, (updated) => {
            if (signal.aborted) return;
            latest = updated;
            setDisconnected(undefined);
            setPartial(updated);
            if (terminal(updated.status)) {
              finish(updated);
              controller.abort();
            }
          }));
        } catch (error) {
          if (error instanceof ApiError && [401, 403, 404].includes(error.status ?? 0)) break;
        }
        if (signal.aborted) return;
        setDisconnected(id);
        try {
          const canonical = await aiChat.message(id!, signal);
          if (signal.aborted) return;
          if (terminal(canonical.status)) { finish(canonical); return; }
        } catch (error) {
          if (signal.aborted || (error instanceof ApiError && [401, 403, 404].includes(error.status ?? 0))) return;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
          timer = setTimeout(resolve, Math.min(8000, 750 * 2 ** retry));
        });
      }
      if (!signal.aborted) setDisconnected(id);
    }
    void follow();
    return () => {
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
      wake?.();
    };
    // Message ID, not the accumulated text, owns the connection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, enabled, attempt, finish]);
  return { partial: partial?.id === id ? partial : undefined, disconnected: id !== undefined && disconnected === id,
    reconnect: () => setAttempt((value) => value + 1) };
}
