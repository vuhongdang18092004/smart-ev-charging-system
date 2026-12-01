import { useState } from 'react';
import { Alert, FlatList, Modal, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BaseButton } from '@/src/components/base/BaseButton';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, spacing } from '@/src/constants/theme';
import type { useAIChat } from '../hooks/useAIChat';
import { titleInput, type Conversation } from '../schemas/chat';
import { chatError } from '../constants';
import { ChatIcon } from './ChatMessage';

export function ConversationHistory({ chat, close }: { chat: ReturnType<typeof useAIChat>; close: () => void }) {
  const colors = Colors[useColorScheme()];
  const [editing, setEditing] = useState<Conversation>();
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const list = [...new Map(chat.list.data?.pages.flatMap((page) => page.content).map((item) => [item.id, item])).values()];
  async function change(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await action(); }
    catch (failure) { setError(chatError(failure)); }
    finally { setBusy(false); }
  }
  return <Modal visible presentationStyle="fullScreen" onRequestClose={close}>
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.row}>
        <ThemedText type="subtitle">Lịch sử hội thoại</ThemedText>
        <ChatIcon name="close-outline" label="Đóng lịch sử" onPress={close} />
      </View>
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {editing && <View style={styles.edit}>
        <TextInput accessibilityLabel="Tiêu đề hội thoại" value={title} onChangeText={setTitle} maxLength={255}
          style={[styles.field, { color: colors.text, borderColor: colors.outline }]} />
        <View style={styles.row}>
          <BaseButton secondary label="Hủy" onPress={() => setEditing(undefined)} disabled={busy} />
          <BaseButton label="Lưu tên" disabled={busy || !titleInput.safeParse(title).success} onPress={() =>
            void change(async () => { await chat.changeTitle(editing.id, title.trim()); setEditing(undefined); })} />
        </View>
      </View>}
      <FlatList data={list} keyExtractor={(row) => row.id} keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<ThemedText>{chat.list.isPending ? 'Đang tải…' : chat.list.isError ? chatError(chat.list.error) : 'Chưa có hội thoại.'}</ThemedText>}
        ListFooterComponent={chat.list.isError || chat.list.isFetchNextPageError
          ? <BaseButton secondary label="Thử tải lại" onPress={() => void chat.list.refetch()} />
          : chat.list.hasNextPage ? <BaseButton secondary label="Tải thêm" disabled={chat.list.isFetchingNextPage}
            onPress={() => void chat.list.fetchNextPage()} /> : undefined}
        renderItem={({ item }) => <View style={[styles.entry, { backgroundColor: item.id === chat.selected ? colors.success : colors.surface }]}>
          <ThemedText type="defaultSemiBold" numberOfLines={2}>{item.title}</ThemedText>
          <ThemedText>{new Date(item.updated_at).toLocaleString('vi-VN')}{item.id === chat.selected ? ' · Đang mở' : ''}</ThemedText>
          <View style={styles.row}>
            <BaseButton secondary label="Mở" disabled={busy || chat.busy} onPress={() => { chat.open(item.id); close(); }} />
            <ChatIcon name="pencil-outline" label="Đổi tên" disabled={busy} onPress={() => { setEditing(item); setTitle(item.title); }} />
            <ChatIcon name="trash-outline" label="Xóa hội thoại" disabled={busy || chat.busy} onPress={() => Alert.alert(
              'Xóa hội thoại?', item.title, [{ text: 'Quay lại', style: 'cancel' },
                { text: 'Xóa', style: 'destructive', onPress: () => void change(() => chat.deleteConversation(item.id)) }])} />
          </View>
        </View>} />
    </SafeAreaView>
  </Modal>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, padding: spacing.lg, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  entry: { marginVertical: spacing.xs, padding: spacing.md, gap: spacing.xs, borderRadius: radius.card },
  edit: { gap: spacing.sm },
  field: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, padding: spacing.md },
});
