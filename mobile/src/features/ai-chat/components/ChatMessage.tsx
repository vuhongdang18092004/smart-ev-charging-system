import { memo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { ThemedText } from '@/components/themed-text';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { Colors } from '@/constants/theme';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';
import { terminal, type Message } from '../schemas/chat';
import { generationError } from '../constants';
import { AIConfirmationCard } from './AIConfirmationCard';
import { confirmationAction } from '../schemas/confirmation';
import { AIActionButton } from './AIActionButton';

export function ChatIcon({ name, label, onPress, disabled }: {
  name: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; disabled?: boolean;
}) {
  const colors = Colors[useColorScheme()];
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
    onPress={onPress} disabled={disabled} style={[styles.icon, { opacity: disabled ? 0.4 : 1 }]}>
    <Ionicons name={name} color={colors.tint} size={sizing.icon} />
  </Pressable>;
}

function Markdown({ content }: { content: string }) {
  return <>{content.split('\n').map((source, i) => {
    if (/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(source)) return null;
    const heading = /^#{1,6}\s/.test(source);
    const line = source.replace(/^#{1,6}\s+/, '').replace(/^\s*[-*+]\s+/, '• ');
    return <ThemedText key={i} selectable style={heading ? styles.heading : undefined}>
      {line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|_[^_]+_)/).map((part, j) =>
        part.startsWith('**') && part.endsWith('**')
          ? <ThemedText key={j} style={styles.heading}>{part.slice(2, -2)}</ThemedText>
          : /^[*_].+[*_]$/.test(part)
            ? <ThemedText key={j} style={styles.italic}>{part.slice(1, -1)}</ThemedText> : part)}
    </ThemedText>;
  })}</>;
}

export const ChatMessage = memo(function ChatMessage({ message, reading, busy, copyError, read, stop, retry }: {
  message: Message; reading: boolean; busy: boolean; copyError: (text: string) => void;
  read: (message: Message) => void; stop: () => void; retry: (id: string) => void;
}) {
  const colors = Colors[useColorScheme()];
  const user = message.role === 'USER';
  const complete = terminal(message.status);
  const hasConfirmation=message.actions.some(item=>confirmationAction.safeParse(item).success);
  const [copied, setCopied] = useState(false);
  return <View style={[styles.message, user ? styles.user : styles.assistant,
    { backgroundColor: user ? colors.success : colors.surface }]}>
    {!user && <ThemedText style={[styles.caption, { color: colors.tint }]}>ChargeOps Assistant</ThemedText>}
    {user ? <ThemedText selectable>{message.content}</ThemedText> : <Markdown content={message.content} />}
    {user && !complete && <ThemedText style={styles.caption}>Đang gửi…</ThemedText>}
    {!user && !complete && <ThemedText style={styles.caption}>Đang trả lời…</ThemedText>}
    {message.status === 'CANCELLED' && <ThemedText style={styles.caption}>Đã dừng</ThemedText>}
    {message.status === 'FAILED' && <ThemedText style={[styles.caption, { color: colors.danger }]}>{generationError(message.error_code)}</ThemedText>}
    {!user && complete && <>
      {message.status === 'COMPLETED' && message.actions.map((item, index) => {
        const confirmation=confirmationAction.safeParse(item);
        return confirmation.success ? <AIConfirmationCard key={index} id={confirmation.data.payload.confirmation_id} />
          : <AIActionButton key={index} value={item} />;
      })}
      <View style={styles.actions}>
        {!!message.content && <ChatIcon name={copied ? 'checkmark-outline' : 'copy-outline'} label={copied ? 'Đã sao chép' : 'Sao chép'}
          onPress={() => void Clipboard.setStringAsync(message.content).then((success) => {
            if (success) setCopied(true);
            else copyError('Không sao chép được câu trả lời.');
          }).catch(() => copyError('Không sao chép được câu trả lời.'))} />}
        {!!message.content && <ChatIcon name={reading ? 'stop-outline' : 'volume-medium-outline'}
          label={reading ? 'Dừng đọc' : 'Đọc câu trả lời'} onPress={reading ? stop : () => read(message)} />}
        {!hasConfirmation && <ChatIcon name="refresh-outline" disabled={busy} label={message.status === 'COMPLETED' ? 'Tạo lại câu trả lời' : 'Thử trả lời lại'}
          onPress={() => retry(message.id)} />}
      </View>
    </>}
  </View>;
});

const styles = StyleSheet.create({
  icon: { minHeight: sizing.touch, minWidth: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  message: { padding: spacing.md, marginHorizontal: spacing.lg, marginVertical: spacing.xs, borderRadius: radius.card },
  user: { alignSelf: 'flex-end', maxWidth: '86%' },
  assistant: { alignSelf: 'stretch' },
  heading: { fontFamily: 'Inter_700Bold' },
  italic: { fontStyle: 'italic' },
  caption: { fontSize: typography.caption },
  actions: { flexDirection: 'row' },
});
