import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, spacing, typography } from '@/src/constants/theme';
import { ApiError } from '@/src/lib/api/apiError';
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
  result: StationChatResult;
}

export function StationChatScreen() {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const sequence = useRef(0);
  const ask = useMutation({ mutationFn: askStationChat, retry: false });

  async function send() {
    const text = question.trim();
    if (!text || submitting.current) return;
    submitting.current = true;
    setError('');
    try {
      const result = await ask.mutateAsync({ question: text, context: turns.at(-1)?.result.context });
      const id = ++sequence.current;
      setTurns((past) => [...past.slice(1 - MAX_TURNS), { id, question: text, result }]);
      setQuestion('');
      Keyboard.dismiss();
    } catch (failure) {
      setError(failure instanceof ApiError && failure.status === 429 ? copy.limit : copy.unavailable);
    } finally {
      submitting.current = false;
    }
  }

  return (
    <DriverScreen title={copy.title} description={copy.intro}>
      {turns.length === 0 ? (
        <DriverCard tone="subtle">
          <View style={styles.introHeader}>
            <View style={[styles.aiBadge, { backgroundColor: colors.success }]}>
              <Ionicons name="sparkles" size={18} color={colors.tint} />
            </View>
            <ThemedText type="subtitle">{copy.quickQuestions}</ThemedText>
          </View>
          <View style={styles.chipWrap}>
            {copy.examples.map((example) => (
              <ChoiceChip key={example} label={example} selected={question === example}
                onPress={() => { if (!ask.isPending) setQuestion(example); }} />
            ))}
          </View>
        </DriverCard>
      ) : (
        <BaseButton secondary label={copy.reset} icon="refresh-outline" disabled={ask.isPending}
          onPress={() => { setTurns([]); setError(''); setQuestion(''); }} />
      )}

      <DriverCard>
        <BaseInput label={copy.question} value={question} onChangeText={setQuestion} editable={!ask.isPending}
          onSubmitEditing={() => void send()} returnKeyType="send" maxLength={MAX_QUESTION_LENGTH} />
        <View style={styles.actionsRow}>
          <BaseButton label={ask.isPending ? copy.sending : copy.send} icon="send-outline" style={styles.grow}
            disabled={ask.isPending || !question.trim()} onPress={() => void send()} />
          <BaseButton secondary label={copy.openMap} icon="map-outline" onPress={() => router.navigate('/stations')} />
        </View>
        {error !== '' && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
      </DriverCard>

      {turns.slice().reverse().map((turn) => (
        <View key={turn.id} style={styles.turnGroup}>
          <View style={[styles.userBubble, { backgroundColor: colors.tint }]}>
            <ThemedText type="defaultSemiBold" style={{ color: colors.onTint }}>{turn.question}</ThemedText>
          </View>
          <DriverCard>
            <View style={styles.aiHeader}>
              <Ionicons name="sparkles-outline" size={16} color={colors.tint} />
              <ThemedText style={[styles.aiLabel, { color: colors.tint }]}>{copy.assistant}</ThemedText>
            </View>
            <ThemedText accessibilityLiveRegion="polite">{turn.result.message}</ThemedText>
            {turn.result.stations.map((station) => (
              <DriverCard key={station.id} tone="subtle">
                <ThemedText type="defaultSemiBold">{station.name}</ThemedText>
                <ThemedText style={{ color: colors.icon }}>{station.address || copy.unknown}</ThemedText>
                <ThemedText>{copy.price} · {station.price_per_kwh == null ? copy.unknown : formatStationPrice(station.price_per_kwh)}</ThemedText>
                <ThemedText>{copy.power} · {station.max_power_kw == null ? copy.unknown : `${number.format(station.max_power_kw)} kW`}</ThemedText>
                <ThemedText>{copy.connectors} · {station.connector_codes.join(', ') || copy.unknown}</ThemedText>
                <ThemedText>{station.always_open ? copy.always : `${copy.hours} · ${station.opening_time && station.closing_time
                  ? `${station.opening_time.slice(0, 5)}–${station.closing_time.slice(0, 5)}` : copy.unknown}`}</ThemedText>
                <ThemedText>{copy.status} · {Object.entries(DRIVER_COPY.stationStatuses)
                  .find(([status]) => status === station.status)?.[1] ?? copy.unknown}</ThemedText>
                <BaseButton secondary label={copy.view} icon="arrow-forward"
                  onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })} />
              </DriverCard>
            ))}
          </DriverCard>
        </View>
      ))}
    </DriverScreen>
  );
}

const styles = StyleSheet.create({
  introHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  aiBadge: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  grow: { flexGrow: 1 },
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
