import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useEffect, useCallback, useRef, useState } from 'react';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { QUERY, formatDate } from '@/src/features/membership/constants';
import { useMembership } from '@/src/features/membership/hooks';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import { useTripOperation } from '../hooks/useTripOperation';
import type { TripDraft } from '../schemas/tripDraftSchema';
import { tripWorkflowService as service } from '../services/tripWorkflowService';
import { previewPrefix, sessionLifetime, suggestionResultKey, type SuggestionSession } from '../utils/suggestionSession';
import { toSuggestionInput } from '../utils/tripSuggestionInput';

const log = createDevLogger('TripSuggestion');

export function TripRecommendations({ draft }: { draft: TripDraft }) {
  return <TripRecommendationSession key={JSON.stringify(draft)} draft={draft} />;
}

function TripRecommendationSession({ draft }: { draft: TripDraft }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const cache = useQueryClient();
  // This component is keyed by the draft, including vehicle and battery settings.
  useEffect(() => { cache.removeQueries({ queryKey: previewPrefix }); }, [cache]);
  const membership = useMembership();
  const [quotaRejected, setQuotaRejected] = useState(false);
  const mutation = useMutation({ mutationFn: service.suggest });
  const focused = useRef(false);
  const { run, error } = useTripOperation(() => setQuotaRejected(true));
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));

  function suggest() {
    void run('suggest', async () => {
      log.debug('reading form', {
        hasVehicle: !!draft.vehicleId, hasOrigin: !!draft.origin.coordinates,
        hasDestination: !!draft.destination, hasResolvedDestination: !!draft.destination?.coordinates,
      });
      const input = toSuggestionInput(draft);
      const expiresAt = Date.now() + sessionLifetime;
      setQuotaRejected(false);
      try {
        const suggestion = await mutation.mutateAsync(input);
        if (!focused.current) return;
        cache.removeQueries({ queryKey: previewPrefix });
        cache.setQueryData<SuggestionSession>(suggestionResultKey(suggestion.suggestion_id), {
          expiresAt, suggestion, origin: input.origin, destination: input.destination, searchRadiusKm: input.search_radius_km,
          hasDestination: input.destination !== null,
        });
        router.push({ pathname: '/trip-suggestion-results', params: { id: suggestion.suggestion_id } });
      }
      finally { await cache.invalidateQueries({ queryKey: QUERY.membership }); }
    }, copy.calculationFailed);
  }

  return (
    <DriverCard>
      {membership.data?.total_remaining != null && (
        <StatusBadge icon="flash-outline" tone="energy" label={`Còn ${membership.data.total_remaining} lượt gợi ý`} />
      )}
      {(membership.data?.total_remaining === 0 || (quotaRejected && (!membership.data || membership.isError))) && <>
        <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>Bạn đã hết lượt gợi ý.</ThemedText>
        {!!membership.data?.next_reset_at && Number.isFinite(Date.parse(membership.data.next_reset_at)) && <ThemedText style={{ color: colors.icon }}>{`Lượt miễn phí được đặt lại vào ${formatDate(membership.data.next_reset_at)}`}</ThemedText>}
        {membership.data?.can_upgrade && <BaseButton secondary label="Nâng cấp VIP" icon="sparkles-outline" onPress={() => router.push('/vip')} />}
      </>}
      <BaseButton variant="primary" size="lg" loading={mutation.isPending}
        label={mutation.isPending ? copy.calculating : copy.suggest} icon="flash" disabled={mutation.isPending} onPress={suggest} />
      {!!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
    </DriverCard>
  );
}
