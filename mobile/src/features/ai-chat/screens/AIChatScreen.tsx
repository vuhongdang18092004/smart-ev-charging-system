import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors } from '@/constants/theme';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { useAuth } from '@/src/providers/AuthProvider';
import { useCurrentPosition } from '@/src/features/maps/hooks/useCurrentPosition';
import { useAIChat } from '../hooks/useAIChat';
import { useTextToSpeech, useVoiceInput } from '../hooks/useChatAudio';
import { ChatIcon, ChatMessage } from '../components/ChatMessage';
import { ConversationHistory } from '../components/ConversationHistory';
import { chatError, prompts } from '../constants';
import { MAX_MESSAGE, messageInput, terminal, type Message, type InputType } from '../schemas/chat';
import { useAiEntry } from '../store/aiEntry';

export function AIChatScreen() {
  const { state } = useAuth();
  return state.status === 'authenticated' ? <ChatSession key={state.user.id} owner={state.user.id} /> : null;
}

function ChatSession({ owner }: { owner: string }) {
  const colors = Colors[useColorScheme()];
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [showHistory, setShowHistory] = useState(false);
  const [notice, setNotice] = useState('');
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const [voiceId, setVoiceId] = useState<string>();
  const list = useRef<FlatList<Message>>(null);
  const foreground = focused && appActive;
  const chat = useAIChat(owner, foreground);
  const position = useCurrentPosition();
  const currentScope = useRef<string | undefined>(chat.selected);
  useEffect(() => { currentScope.current = foreground ? chat.selected : undefined; }, [chat.selected, foreground]);
  const locationStamp = useRef(0);
  useEffect(() => () => { locationStamp.current++; }, [chat.selected, foreground]);
  const locationBusy = useRef(false);
  async function submit(text: string, type?: InputType, forceLocation = false) {
    if (locationBusy.current || !foreground || !messageInput.safeParse(text).success) return;
    if (!forceLocation && !/quanh mình|quanh tôi|gần tôi|gần mình|vị trí hiện tại|near me|around me|my current location/i.test(text)) return chat.submit(text, type);
    locationBusy.current = true;
    const stamp = locationStamp.current;
    try {
      const point = await position.locate();
      if (stamp !== locationStamp.current || currentScope.current !== chat.selected) return;
      if (!point) {
        chat.setDraft(text);
        setNotice('Không lấy được vị trí. Hãy cấp quyền hoặc nhập tên địa điểm.');
        return;
      }
      return chat.submit(text, type, { longitude: point[0], latitude: point[1], captured_at: new Date().toISOString() });
    } finally { locationBusy.current = false; }
  }
  const audioEnabled = foreground && !showHistory;
  const speech = useTextToSpeech(audioEnabled, setNotice);
  const voice = useVoiceInput(audioEnabled, (text) => {
    setNotice('');
    void submit(text, 'VOICE').then((id) => { if (id) setVoiceId(id); });
  }, setNotice);
  const entry = useAiEntry((state) => state.entry);
  const consuming = useRef<typeof entry>(undefined);
  const speaking = useRef<string>(undefined);
  const voiceReply = chat.messages.find((item) => item.id === voiceId && terminal(item.status));
  const recording = voice.state !== 'idle';
  const loadingConversation = !!chat.selected && chat.history.isPending;

  useEffect(() => {
    const listener = AppState.addEventListener('change', (state) => setAppActive(state === 'active'));
    return () => listener.remove();
  }, []);
  useEffect(() => {
    if (!entry || !foreground || entry === consuming.current) return;
    consuming.current = entry;
    useAiEntry.setState({ entry: undefined });
    if (entry.owner === owner && !chat.draft && !chat.busy && !chat.active) chat.setDraft(entry.context.prompt.slice(0, MAX_MESSAGE));
  }, [entry, foreground, owner, chat]);
  useEffect(() => {
    if (!voiceId || !voiceReply || speaking.current === voiceId) return;
    speaking.current = voiceId;
    if (audioEnabled && voiceReply.status === 'COMPLETED') void speech.read(voiceReply);
  }, [voiceId, voiceReply, audioEnabled, speech]);

  function changeConversation() {
    setNotice('');
    speech.stop();
    voice.cancel();
    setVoiceId(undefined);
    chat.open();
  }
  const empty = !chat.selected && chat.messages.length === 0;
  const loadError = chat.history.isError ? chat.history.error : chat.detail.error;
  const displayed = chat.messages.map((message) => message.id === chat.stream.partial?.id ? chat.stream.partial : message);

  return <SafeAreaView edges={['top', 'left', 'right']} style={[styles.screen, { backgroundColor: colors.background }]}>
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { borderBottomColor: colors.outline }]}>
        <Ionicons name="sparkles-outline" size={sizing.icon} color={colors.tint} />
        <View style={styles.title}>
          <ThemedText type="defaultSemiBold">ChargeOps Assistant</ThemedText>
          {chat.detail.data && <ThemedText numberOfLines={1}>{chat.detail.data.title}</ThemedText>}
        </View>
        <ChatIcon name="time-outline" label="Lịch sử hội thoại" disabled={chat.busy} onPress={() => setShowHistory(true)} />
        <ChatIcon name="add-outline" label="Hội thoại mới" disabled={chat.busy} onPress={changeConversation} />
      </View>
      {empty ? <FlatList style={styles.screen} data={prompts} keyExtractor={(prompt) => prompt}
        contentContainerStyle={styles.intro} keyboardShouldPersistTaps="handled"
        ListHeaderComponent={<View style={styles.introHeader}>
          <Ionicons name="sparkles" size={sizing.touch} color={colors.tint} />
          <ThemedText type="subtitle">Bạn muốn tìm hiểu điều gì?</ThemedText>
          <ThemedText>Tìm, xem chi tiết và mở chỉ đường đến trạm sạc.</ThemedText>
        </View>}
        renderItem={({ item }) => <BaseButton secondary label={item} disabled={recording || chat.busy} onPress={() => chat.setDraft(item)} />} />
        : <FlatList key={chat.selected ?? 'new'} ref={list} style={styles.screen} inverted data={displayed}
          keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled"
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 45 }}
          onScroll={({ nativeEvent }) => setAwayFromBottom(nativeEvent.contentOffset.y > 100)} scrollEventThrottle={100}
          ListEmptyComponent={<View style={styles.listState}>
            <ThemedText>{loadError ? chatError(loadError) : chat.history.isPending ? 'Đang tải tin nhắn…' : 'Chưa có tin nhắn.'}</ThemedText>
            {!!loadError && <BaseButton secondary label="Thử tải lại" onPress={() => { void chat.history.refetch(); void chat.detail.refetch(); }} />}
          </View>}
          ListFooterComponent={chat.history.hasNextPage ? <View style={styles.listState}>
            <BaseButton secondary label="Tải tin nhắn cũ hơn" disabled={chat.history.isFetchingNextPage} onPress={() => void chat.history.fetchNextPage()} />
          </View> : undefined}
          renderItem={({ item }) => <ChatMessage message={item} reading={speech.reading === item.id}
            busy={chat.busy || !!chat.active} copyError={setNotice} read={speech.read} stop={speech.stop} retry={chat.retry} />} />}
      {awayFromBottom && !empty && <View style={styles.jump}><ChatIcon name="arrow-down-outline" label="Đến tin nhắn mới nhất"
        onPress={() => list.current?.scrollToOffset({ offset: 0, animated: true })} /></View>}
      {chat.stream.disconnected && <BaseButton secondary label="Kết nối gián đoạn · Kết nối lại"
        onPress={chat.stream.reconnect} />}
      {!!(chat.error || notice) && <ThemedText accessibilityRole="alert" style={[styles.notice, { color: colors.danger }]}>{chat.error || notice}</ThemedText>}
      {recording && <View style={styles.voice}>
        <ThemedText accessibilityLiveRegion="polite">{voice.interim || (voice.state === 'permission' ? 'Đang xin quyền…' : 'Đang nghe…')}</ThemedText>
        <View style={styles.controls}>
          <BaseButton secondary label="Hủy ghi" onPress={voice.cancel} />
          <BaseButton label="Dừng ghi và gửi" disabled={voice.state !== 'listening'} onPress={voice.stop} />
        </View>
      </View>}
      <View style={[styles.composer, { backgroundColor: colors.surface, borderTopColor: colors.outline }]}>
        <TextInput accessibilityLabel="Tin nhắn" placeholder="Nhập câu hỏi" placeholderTextColor={colors.icon}
          multiline editable={!recording} value={chat.draft} onChangeText={chat.setDraft} maxLength={MAX_MESSAGE}
          style={[styles.input, { color: colors.text, backgroundColor: colors.subtle }]} />
        <ChatIcon name="mic-outline" label={voice.available ? 'Nhận dạng giọng nói' : 'Giọng nói cần Development Build'}
          disabled={recording || loadingConversation || !!chat.draft.trim() || !!chat.active || chat.busy}
          onPress={() => { setNotice(''); speech.stop(); void voice.start(); }} />
        {!chat.active && <ChatIcon name="locate-outline" label="Gửi kèm vị trí hiện tại"
          disabled={loadingConversation || chat.busy || recording || position.locating || !messageInput.safeParse(chat.draft).success}
          onPress={() => { setNotice(''); void submit(chat.draft, undefined, true); }} />}
        {chat.active ? <ChatIcon name="stop-circle-outline" label={chat.cancelling ? 'Đang dừng' : 'Dừng trợ lý'}
          disabled={chat.cancelling} onPress={() => { setVoiceId(undefined); speech.stop(); void chat.stop(); }} />
          : <ChatIcon name="send" label="Gửi tin nhắn" disabled={chat.busy || recording || loadingConversation || !messageInput.safeParse(chat.draft).success}
            onPress={() => { setNotice(''); void submit(chat.draft); }} />}
      </View>
    </KeyboardAvoidingView>
    {showHistory && <ConversationHistory chat={chat} close={() => setShowHistory(false)} />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
  title: { flex: 1 },
  intro: { flexGrow: 1, justifyContent: 'center', padding: spacing.lg, gap: spacing.sm, width: '100%', maxWidth: sizing.contentMax, alignSelf: 'center' },
  introHeader: { gap: spacing.sm, paddingBottom: spacing.md },
  listState: { padding: spacing.lg, gap: spacing.sm },
  jump: { alignSelf: 'center' },
  composer: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'flex-end', padding: spacing.sm },
  input: { flex: 1, minHeight: sizing.touch, maxHeight: sizing.touch * 3, padding: spacing.md,
    borderRadius: radius.card, textAlignVertical: 'top' },
  notice: { paddingHorizontal: spacing.lg },
  voice: { padding: spacing.md, gap: spacing.sm },
  controls: { flexDirection: 'row', gap: spacing.sm },
});
