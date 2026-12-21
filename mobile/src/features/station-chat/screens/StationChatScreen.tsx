import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { SafeAreaView } from 'react-native-safe-area-context';
import { IconButton } from '@/src/components/base/IconButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';
import { formatStationPrice } from '@/src/features/stations/utils/stationPrice';
import { STATION_CHAT_COPY as copy } from '../constants/stationChatCopy';
import { askStationChat } from '../services/stationChatService';
import type { StationChatResult } from '../types/stationChat';

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const MAX_TURNS = 12;
const MAX_QUESTION_LENGTH = 500;

interface Turn {
  id: number;
  question: string;
  result?: StationChatResult;
  status: 'pending' | 'success' | 'error';
}

export function StationChatScreen() {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const history = useRef<ScrollViewInstance>(null);
  const revealLatest = useRef<number | null>(null);
  const submitting = useRef(false);
  const sequence = useRef(0);
  const ask = useMutation({ mutationFn: askStationChat, retry: false });

  async function send(retryTurn?: Turn) {
    const text = retryTurn?.question ?? question.trim();
    if (!text || submitting.current) return;
    submitting.current = true;
    setIsSubmitting(true);
    const id = retryTurn?.id ?? ++sequence.current;
    if (retryTurn) {
      setTurns((past) => past.map((turn) => turn.id === id ? { ...turn, status: 'pending' } : turn));
    } else {
      setTurns((past) => [...past.slice(-(MAX_TURNS - 1)), { id, question: text, status: 'pending' }]);
      setQuestion('');
      revealLatest.current = id;
    }
    try {
      const previous = retryTurn ? turns.filter((turn) => turn.id !== id).at(-1) : turns.at(-1);
      const result = await ask.mutateAsync({ question: text, context: previous?.result?.context });
      setTurns((past) => past.map((turn) => turn.id === id ? { ...turn, result, status: 'success' } : turn));
    } catch {
      setTurns((past) => past.map((turn) => turn.id === id ? { ...turn, status: 'error' } : turn));
    } finally {
      submitting.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.frame}>
        <View style={styles.toolbar}>
          <View style={[styles.aiBadge, { backgroundColor: colors.secondarySurface }]}>
            <Ionicons name="sparkles" size={20} color={colors.textPrimary} />
          </View>
          <View style={styles.fill}>
            <ThemedText type="cardTitle" accessibilityRole="header">{copy.assistant}</ThemedText>
            <ThemedText type="caption">{copy.title}</ThemedText>
          </View>
          <IconButton icon="map-outline" tone="info" accessibilityLabel={copy.openMap} onPress={() => router.navigate('/stations')} />
          {turns.length > 0 && <IconButton icon="refresh-outline" accessibilityLabel={copy.reset} disabled={isSubmitting}
            onPress={() => { setTurns([]); setQuestion(''); }} />}
        </View>
        <ScrollView ref={history} style={styles.fill} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.history}>
          {turns.length === 0 && (
            <DriverCard variant="hero" tone="energy">
              <ThemedText type="sectionTitle">Bạn muốn tìm trạm nào?</ThemedText>
              <ThemedText type="body">{copy.intro}</ThemedText>
              <ThemedText type="label">{copy.quickQuestions}</ThemedText>
              <View style={styles.chipWrap}>
                {copy.examples.map((example) => (
                  <ChoiceChip key={example} label={example} tone="energy" disabled={ask.isPending} selected={question === example}
                    onPress={() => { if (!ask.isPending) setQuestion(example); }} />
                ))}
              </View>
            </DriverCard>
          )}
          {turns.map((turn) => (
            <View key={turn.id} style={styles.turnGroup} onLayout={event => {
              if (revealLatest.current !== turn.id) return;
              revealLatest.current = null;
              history.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - spacing.md) });
            }}>
              <View style={[styles.userBubble, { backgroundColor: colors.tint }]}>
                <ThemedText type="body" style={{ color: colors.onTint }}>{turn.question}</ThemedText>
              </View>
              {turn.status === 'pending' ? <DriverCard>
                <ThemedText accessibilityLiveRegion="polite">{copy.sending}</ThemedText>
              </DriverCard> : turn.status === 'error' ? <DriverCard>
                <ThemedText type="caption" accessibilityRole="alert" style={{ color: colors.danger }}>{copy.unavailable}</ThemedText>
                <BaseButton variant="soft" size="sm" label={copy.retry} disabled={isSubmitting} onPress={() => void send(turn)} />
              </DriverCard> : <DriverCard>
                <View style={styles.aiHeader}>
                  <Ionicons name="sparkles-outline" size={16} color={colors.tint} />
                  <ThemedText style={[styles.aiLabel, { color: colors.tint }]}>{copy.assistant}</ThemedText>
                </View>
                <ThemedText accessibilityLiveRegion="polite">{turn.result?.message}</ThemedText>
                {(turn.result?.stations ?? []).map((station) => (
                  <DriverCard key={station.id} density="compact" variant="outlined">
                    <ThemedText type="defaultSemiBold">{station.name}</ThemedText>
                    <ThemedText style={{ color: colors.icon }}>{station.address || copy.unknown}</ThemedText>
                    <ThemedText>{copy.price} · {station.price_per_kwh == null ? copy.unknown : formatStationPrice(station.price_per_kwh)}</ThemedText>
                    <ThemedText>{copy.power} · {station.max_power_kw == null ? copy.unknown : `${number.format(station.max_power_kw)} kW`}</ThemedText>
                    <ThemedText>{copy.connectors} · {station.connector_codes.join(', ') || copy.unknown}</ThemedText>
                    <ThemedText>{station.always_open ? copy.always : `${copy.hours} · ${station.opening_time && station.closing_time
                      ? `${station.opening_time.slice(0, 5)}–${station.closing_time.slice(0, 5)}` : copy.unknown}`}</ThemedText>
                    <ThemedText>{copy.status} · {Object.entries(DRIVER_COPY.stationStatuses)
                      .find(([status]) => status === station.status)?.[1] ?? copy.unknown}</ThemedText>
                    <BaseButton variant="soft" size="sm" label={copy.view} icon="arrow-forward"
                      onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })} />
                  </DriverCard>
                ))}
              </DriverCard>}
            </View>
          ))}
        </ScrollView>
        <View style={[styles.composer, { backgroundColor: colors.surface }]}>
          <View style={styles.actionsRow}>
            <View style={styles.fill}>
              <BaseInput label={copy.question} hideLabel placeholder={copy.question} multiline scrollEnabled
                value={question} onChangeText={setQuestion} editable={!isSubmitting} maxLength={MAX_QUESTION_LENGTH}
                style={styles.input} />
            </View>
            <IconButton icon="send" tone="brand" variant="solid" accessibilityLabel={copy.send} loading={isSubmitting}
              disabled={isSubmitting || !question.trim()} onPress={() => void send()} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  frame: { flex: 1, width: '100%', maxWidth: sizing.contentMax, alignSelf: 'center' },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm },
  history: { padding: spacing.md, gap: spacing.lg },
  composer: { gap: spacing.xs, padding: spacing.sm },
  input: { minHeight: sizing.touch, maxHeight: 120 },
  aiBadge: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  turnGroup: { gap: spacing.sm },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    borderRadius: radius.card,
    borderBottomRightRadius: 4,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  aiHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  aiLabel: { fontSize: typography.caption, fontFamily: 'Inter_700Bold' },
});
