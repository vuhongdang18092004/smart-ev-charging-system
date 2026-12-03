import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { ApiError, describeApiError } from '@/src/lib/api/apiError';
import { QUERY, formatDate } from '@/src/features/membership/constants';
import { useMembership } from '@/src/features/membership/hooks';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { TripDraft } from '../schemas/tripDraftSchema';
import { SuggestionResponseError, tripWorkflowService as service } from '../services/tripWorkflowService';
import type { SuggestionStation, TripPlanPreview, TripStop, TripSuggestion } from '../types/tripWorkflow';
import { tripPlanActions } from '../utils/tripPlanActions';
import { SuggestionInputError, toSuggestionInput } from '../utils/tripSuggestionInput';
import { TripRouteMap } from './TripRouteMap';

const distance = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const log = createDevLogger('TripSuggestion');
const messages = {
  NEARBY: copy.nearby,
  NO_CHARGE_REQUIRED: copy.direct,
  SINGLE_STOP_POSSIBLE: copy.stopPossible,
  MULTI_STOP_REQUIRED: copy.multiStop,
  NO_FEASIBLE_SINGLE_STOP: copy.noSingleStop,
  INSUFFICIENT_INITIAL_RANGE: copy.insufficient,
};

export function TripRecommendations({ draft }: { draft: TripDraft }) {
  return <TripRecommendationSession key={JSON.stringify(draft)} draft={draft} />;
}

// A new input starts a new session, even if the driver later returns to the old input.
function TripRecommendationSession({ draft }: { draft: TripDraft }) {
  const router = useRouter();
  const cache = useQueryClient();
  const membership = useMembership();
  const [quotaRejected, setQuotaRejected] = useState(false);
  const mutation = useMutation({ mutationFn: service.suggest });
  const previewMutation = useMutation({ mutationFn: service.preview });
  const saving = useMutation({ mutationFn: service.save });
  const active = useRef(false);
  const [current, setCurrent] = useState<TripSuggestion>();
  const [preview, setPreview] = useState<TripPlanPreview>();
  const [manual, setManual] = useState<TripStop[]>();
  const [openStation, setOpenStation] = useState<string>();
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const busy = mutation.isPending || previewMutation.isPending || saving.isPending;
  const result = current?.result;
  const actions = tripPlanActions(result?.mode, preview?.source);

  async function run(operation: 'suggest' | 'preview' | 'save', action: () => Promise<void>, fallback: string) {
    if (active.current) return;
    active.current = true;
    setError('');
    try { await action(); }
    catch (failure) {
      if (operation === 'suggest' && failure instanceof ApiError && failure.code === 'error.suggestion-quota-exhausted') {
        setQuotaRejected(true);
        return;
      }
      const details = describeApiError(failure);
      const kind = failure instanceof SuggestionInputError ? 'input-validation'
        : failure instanceof SuggestionResponseError ? 'response-validation' : details.kind;
      const ui = failure instanceof ApiError
        ? failure.code === 'error.trip-plan-invalid' ? 'plan-invalid' : failure.status === 404 ? 'preview-expired' : 'fallback'
        : failure instanceof Error ? 'local-message' : 'fallback';
      log.warn('operation failed', { ...details, kind, operation });
      log.debug('mapped error to UI', { kind, operation, ui });
      setError(ui === 'plan-invalid' ? copy.planInvalid : ui === 'preview-expired' ? copy.previewExpired
        : ui === 'local-message' && failure instanceof Error ? failure.message : fallback);
    } finally { active.current = false; }
  }

  function suggest() {
    void run('suggest', async () => {
      log.debug('reading form', {
        hasVehicle: !!draft.vehicleId, hasOrigin: !!draft.origin.coordinates,
        hasDestination: !!draft.destination, hasResolvedDestination: !!draft.destination?.coordinates,
      });
      const input = toSuggestionInput(draft);
      log.debug('built validated payload', { body: input });
      setCurrent(undefined);
      setPreview(undefined);
      setManual(undefined);
      setOpenStation(undefined);
      setSaved(false);
      setQuotaRejected(false);
      try { setCurrent(await mutation.mutateAsync(input)); }
      finally { await cache.invalidateQueries({ queryKey: QUERY.membership }); }
    }, copy.calculationFailed);
  }

  function prepare(source: 'suggested' | 'manual', stops: TripStop[]) {
    if (!current || !draft.destination || (source === 'manual' && (!actions.manual || stops.length < 2))) return;
    void run('preview', async () => {
      setPreview(undefined);
      setSaved(false);
      const verified = await previewMutation.mutateAsync({ suggestion_id: current.suggestion_id, source, stops });
      if (!verified?.plan_id || verified.source !== source) throw new SuggestionResponseError(copy.calculationFailed);
      log.debug('plan verified', { mode: current.result.mode, source, stops: verified.stops });
      setPreview(verified);
    }, copy.calculationFailed);
  }

  function save() {
    if (!actions.save || !preview || saved) return;
    void run('save', async () => {
      await saving.mutateAsync(preview.plan_id);
      setSaved(true);
    }, copy.saveTripFailed);
  }

  function editStops(stops: TripStop[]) {
    setManual(stops);
    setPreview(undefined);
    setSaved(false);
    setError('');
  }

  function moveStop(index: number, offset: number) {
    if (!manual || index + offset < 0 || index + offset >= manual.length) return;
    const reordered = [...manual];
    const [stop] = reordered.splice(index, 1);
    reordered.splice(index + offset, 0, stop);
    editStops(reordered);
  }

  const selectable = result?.corridor_stations ?? [];
  const stationName = (id: string) => selectable.find((station) => station.station_id === id)?.station_name ?? id;

  return (
    <DriverCard>
      {membership.data && <ThemedText>{`C\u00f2n ${membership.data.total_remaining} l\u01b0\u1ee3t g\u1ee3i \u00fd`}</ThemedText>}
      {(membership.data?.total_remaining === 0 || (quotaRejected && (!membership.data || membership.isError))) && <>
        <ThemedText accessibilityRole="alert">B\u1ea1n \u0111\u00e3 h\u1ebft l\u01b0\u1ee3t g\u1ee3i \u00fd.</ThemedText>
        {membership.data && <ThemedText>{`L\u01b0\u1ee3t mi\u1ec5n ph\u00ed \u0111\u01b0\u1ee3c \u0111\u1eb7t l\u1ea1i v\u00e0o ${formatDate(membership.data.next_reset_at)}`}</ThemedText>}
        {membership.data?.can_upgrade && <BaseButton secondary label="N\u00e2ng c\u1ea5p VIP" onPress={() => router.push('/vip')} />}
      </>}
      <BaseButton label={mutation.isPending ? copy.calculating : copy.suggest} icon="flash" disabled={busy} onPress={suggest} />
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {result && <>
        <ThemedText type="subtitle">{messages[result.mode]}</ThemedText>
        <ThemedText>Tầm chạy ban đầu {distance.format(result.trip_summary.initial_range_km)} km
          {result.trip_summary.direct_distance_km == null ? '' : ` · Tuyến trực tiếp ${distance.format(result.trip_summary.direct_distance_km)} km`}</ThemedText>
        {!preview && result.polyline.length > 1 && <TripRouteMap points={result.polyline} />}
        {(actions.manual ? selectable.length : result.stations.length) === 0 &&
          result.mode !== 'NO_CHARGE_REQUIRED' && result.mode !== 'NO_FEASIBLE_SINGLE_STOP' && <ThemedText>{copy.emptySuggestions}</ThemedText>}
        {result.mode === 'NO_CHARGE_REQUIRED' && draft.destination &&
          <BaseButton secondary label={copy.directPreview} disabled={busy} onPress={() => prepare('suggested', [])} />}
        {result.stations.map((station) => <DriverCard key={station.station_id} tone="subtle">
          <StationSummary station={station} />
          <BaseButton secondary label="Xem chi tiết trạm" disabled={busy}
            onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.station_id } })} />
          {draft.destination && result.mode === 'SINGLE_STOP_POSSIBLE' && station.recommended_connector &&
            <BaseButton secondary label={copy.preview} disabled={busy} onPress={() => {
              const connector = station.recommended_connector;
              if (connector) prepare('suggested', [{ station_id: station.station_id, connector_id: connector.id }]);
            }} />}
        </DriverCard>)}
        {actions.manual && selectable.length > 0 && manual === undefined && <>
          <BaseButton secondary label={copy.manualStops} disabled={busy} onPress={() => editStops([])} />
          {selectable.map((station) => <DriverCard key={station.station_id} tone="subtle">
            <StationSummary station={station} />
          </DriverCard>)}
        </>}
        {actions.manual && manual && <>
          <ThemedText type="subtitle">{copy.manualStops}</ThemedText>
          <ThemedText>{copy.manualLimit}</ThemedText>
          {manual.map((stop, index) => <DriverCard key={stop.station_id}>
            <ThemedText>{index + 1}. {stationName(stop.station_id)}</ThemedText>
            <BaseButton secondary label={copy.moveStopUp} disabled={busy || index === 0} onPress={() => moveStop(index, -1)} />
            <BaseButton secondary label={copy.moveStopDown} disabled={busy || index === manual.length - 1} onPress={() => moveStop(index, 1)} />
            <BaseButton secondary label={copy.removeStop} disabled={busy}
              onPress={() => editStops(manual.filter((item) => item.station_id !== stop.station_id))} />
          </DriverCard>)}
          {selectable.filter((station) => !manual.some((stop) => stop.station_id === station.station_id)).map((station) => (
            <DriverCard key={station.station_id}>
              <BaseButton secondary label={station.station_name} disabled={busy || manual.length >= 5}
                onPress={() => setOpenStation(openStation === station.station_id ? undefined : station.station_id)} />
              {openStation === station.station_id && station.compatible_connectors.map((connector) => (
                <BaseButton key={connector.id} secondary label={connector.code ? `${connector.name} · ${connector.code}` : connector.name}
                  disabled={busy || manual.length >= 5} onPress={() => {
                    editStops([...manual, { station_id: station.station_id, connector_id: connector.id }]);
                    setOpenStation(undefined);
                  }} />
              ))}
            </DriverCard>
          ))}
          <BaseButton secondary label={copy.preview} disabled={busy || manual.length < 2} onPress={() => prepare('manual', manual)} />
        </>}
        {previewMutation.isPending && <ThemedText>{copy.calculating}</ThemedText>}
        {preview && <DriverCard tone="subtle">
          <ThemedText type="subtitle">{copy.preview}</ThemedText>
          <TripRouteMap points={preview.polyline} />
          <ThemedText>{distance.format(preview.distance_km)} km · {distance.format(preview.estimated_minutes)} phút · {money.format(preview.cost_vnd)}</ThemedText>
          {preview.stops.map((stop, index) => <ThemedText key={index}>
            {index + 1}. {stop.station_name} · Pin {distance.format(stop.arrival_soc * 100)}% → {distance.format(stop.departure_soc * 100)}%
          </ThemedText>)}
          <ThemedText>Pin khi đến đích {distance.format(preview.destination_soc * 100)}%</ThemedText>
          {actions.save && (saved ? <ThemedText accessibilityLiveRegion="polite">{copy.saved}</ThemedText>
            : <BaseButton label={saving.isPending ? copy.savingTrip : copy.saveTrip} disabled={busy} onPress={save} />)}
        </DriverCard>}
      </>}
    </DriverCard>
  );
}

function StationSummary({ station }: { station: SuggestionStation }) {
  const kilometers = station.total_distance_km ?? station.distance_from_origin_km;
  return <>
    <ThemedText type="defaultSemiBold">{station.rank ? `${station.rank}. ` : ''}{station.station_name}</ThemedText>
    {!!station.address && <ThemedText>{station.address}</ThemedText>}
    {kilometers != null && <ThemedText>{distance.format(kilometers)} km</ThemedText>}
    {station.drive_time_min != null && <ThemedText>{copy.driveTime(distance.format(station.drive_time_min))}</ThemedText>}
    {station.energy_needed_kwh != null && <ThemedText>{copy.energyToCharge(distance.format(station.energy_needed_kwh))}</ThemedText>}
    {station.soc_on_arrival != null && station.soc_on_departure != null &&
      <ThemedText>{copy.stationSoc(distance.format(station.soc_on_arrival * 100), distance.format(station.soc_on_departure * 100))}</ThemedText>}
    {station.soc_at_destination != null && <ThemedText>{copy.destinationSoc(distance.format(station.soc_at_destination * 100))}</ThemedText>}
    {station.charge_time_min != null && <ThemedText>Sạc khoảng {distance.format(station.charge_time_min)} phút</ThemedText>}
    {station.estimated_cost_vnd != null && <ThemedText>{money.format(station.estimated_cost_vnd)}</ThemedText>}
  </>;
}
