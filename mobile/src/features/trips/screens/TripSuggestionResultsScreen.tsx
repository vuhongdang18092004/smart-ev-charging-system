import { skipToken, useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { radius, spacing, typography } from '@/src/constants/theme';
import { formatVnd } from '@/src/lib/formatVnd';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import { useTripOperation } from '../hooks/useTripOperation';
import { SuggestionResponseError, tripWorkflowService as service } from '../services/tripWorkflowService';
import type { SuggestionStation, TripPlanPreview, TripPlanProgress, TripProgressStop, TripStop } from '../types/tripWorkflow';
import { tripPlanActions } from '../utils/tripPlanActions';
import { suggestionResultKey, type SuggestionSession } from '../utils/suggestionSession';
import { TripRouteMap } from '../components/TripRouteMap';

const distance = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const log = createDevLogger('TripSuggestion');
const messages = {
  NEARBY: copy.nearby,
  NO_CHARGE_REQUIRED: copy.direct,
  SINGLE_STOP_POSSIBLE: copy.stopPossible,
  MULTI_STOP_REQUIRED: copy.multiStop,
  NO_FEASIBLE_SINGLE_STOP: copy.noSingleStop,
  INSUFFICIENT_INITIAL_RANGE: copy.insufficient,
};

export function TripSuggestionResultsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { data } = useQuery<SuggestionSession>({
    queryKey: suggestionResultKey(id ?? ''),
    queryFn: skipToken,
  });
  return <DriverScreen insetTop={false}>
    {data ? <SuggestionResults key={data.suggestion.suggestion_id} session={data} />
      : <>
        <ThemedText>{copy.resultsUnavailable}</ThemedText>
        <BaseButton label={copy.backToHome} onPress={() => router.dismissTo('/')} />
      </>}
  </DriverScreen>;
}

function SuggestionResults({ session: { suggestion: current, hasDestination } }: { session: SuggestionSession }) {
  const router = useRouter();
  const previewMutation = useMutation({ mutationFn: service.preview });
  const progressMutation = useMutation({ mutationFn: service.progress });
  const saving = useMutation({ mutationFn: service.save });
  const [preview, setPreview] = useState<TripPlanPreview>();
  const [manual, setManual] = useState<TripProgressStop[]>([]);
  const [progress, setProgress] = useState<TripPlanProgress>();
  const [rejected, setRejected] = useState<TripPlanProgress>();
  const [openStation, setOpenStation] = useState<string>();
  const [saved, setSaved] = useState(false);
  const { run, error } = useTripOperation();
  const busy = previewMutation.isPending || progressMutation.isPending || saving.isPending;
  const result = current.result;
  const actions = tripPlanActions(result.mode, preview?.source);
  const direct = result.mode === 'NO_CHARGE_REQUIRED';

  function prepare(stops: TripStop[]) {
    if (!hasDestination) return;
    void run('preview', async () => {
      setPreview(undefined);
      setSaved(false);
      const verified = await previewMutation.mutateAsync({ suggestion_id: current.suggestion_id, source: 'suggested', stops });
      if (!verified?.plan_id || verified.source !== 'suggested') throw new SuggestionResponseError(copy.calculationFailed);
      log.debug('plan verified', { mode: current.result.mode, source: verified.source, stops: verified.stops });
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

  function editStops(stops: TripProgressStop[]) {
    void run('preview', async () => {
      setRejected(undefined);
      if (stops.length === 0) {
        setProgress(undefined);
        setPreview(undefined);
      } else {
        const updated = await progressMutation.mutateAsync({
          suggestion_id: current.suggestion_id, source: 'manual', stops,
        });
        if (updated.blocked_station) {
          setRejected(updated);
          return;
        }
        setProgress(updated);
        setPreview(updated.preview ?? undefined);
      }
      setManual(stops);
      setOpenStation(undefined);
      setSaved(false);
    }, copy.calculationFailed);
  }

  function moveStop(index: number, offset: number) {
    if (index + offset < 0 || index + offset >= manual.length) return;
    const reordered = [...manual];
    const [stop] = reordered.splice(index, 1);
    reordered.splice(index + offset, 0, stop);
    editStops(reordered);
  }

  const selectable = result.corridor_stations ?? [];
  const connectorLabel = (connector: SuggestionStation['compatible_connectors'][number], index: number) =>
    [`Cổng ${index + 1}`, connector.code || connector.name,
      connector.connector_power_kw == null ? null : `${distance.format(connector.connector_power_kw)} kW`]
      .filter(Boolean).join(' · ');
  const mapProgress = rejected ?? progress;
  const reserve = result.battery_reserve_point;
  const route = useMemo(() => {
    if (mapProgress) return {
      points: [...mapProgress.reachable, ...mapProgress.beyond_reserve],
      reachable: mapProgress.reachable, beyondReserve: mapProgress.beyond_reserve,
    };
    const points = result.polyline;
    if (!reserve) return { points };
    return { points, reachable: [...points.slice(0, reserve.segment_index + 1), reserve],
      beyondReserve: [reserve, ...points.slice(reserve.segment_index + 1)] };
  }, [mapProgress, reserve, result.polyline]);

  return (
    <>
      <DriverCard style={styles.overview}>
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      <ThemedText type="subtitle">{messages[result.mode]}</ThemedText>
      <ThemedText>Tầm chạy ban đầu {distance.format(result.trip_summary.initial_range_km)} km
        {result.trip_summary.direct_distance_km == null ? '' : ` · Tuyến trực tiếp ${distance.format(result.trip_summary.direct_distance_km)} km`}</ThemedText>
      {actions.manual ? <>
        <TripRouteMap {...route} stations={selectable} stops={mapProgress?.stops}
          endLabel={rejected?.blocked_station ?? undefined} />
        <ThemedText>{copy.rangeLegend}</ThemedText>
        {progress && !progress.preview && !rejected && <ThemedText>{copy.moreChargingNeeded}</ThemedText>}
        {rejected && <>
          <ThemedText accessibilityRole="alert">{copy.stopUnreachable(rejected.blocked_station ?? '')}</ThemedText>
          <BaseButton secondary label={copy.backToAcceptedRoute} disabled={busy} onPress={() => setRejected(undefined)} />
        </>}
      </> : !preview && result.polyline.length > 1 && <TripRouteMap points={result.polyline} stations={result.stations} compact />}
      {(actions.manual ? selectable.length : result.stations.length) === 0 && result.mode !== 'NO_FEASIBLE_SINGLE_STOP' &&
        <ThemedText>{direct ? copy.emptyDestination : copy.emptySuggestions}</ThemedText>}
      {direct && hasDestination &&
        <BaseButton secondary label={copy.directPreview} disabled={busy} onPress={() => prepare([])} />}
      </DriverCard>
      {result.stations.length > 0 && <View style={styles.rankedList}>
        {direct && <ThemedText type="subtitle">{copy.destinationStations}</ThemedText>}
        {result.stations.map((station) => {
          const connector = station.recommended_connector;
          const canPreview = hasDestination && result.mode === 'SINGLE_STOP_POSSIBLE' && connector;
          return <RankedStationCard key={station.station_id} station={station} busy={busy} direct={direct}
            onDetails={() => router.push({ pathname: '/stations/[id]', params: { id: station.station_id } })}
            onPreview={canPreview ? () => prepare([{ station_id: station.station_id, connector_id: connector.id }]) : undefined} />;
        })}
      </View>}
      {actions.manual && selectable.length > 0 && <DriverCard>
        <ThemedText type="subtitle">{copy.manualStops}</ThemedText>
        <ThemedText>{copy.manualLimit}</ThemedText>
        {progress && <ThemedText>{copy.remainingRange(distance.format(progress.remaining_range_km))}</ThemedText>}
        {manual.map((stop, index) => {
          const station = selectable.find((item) => item.station_id === stop.station_id);
          const connectors = station?.compatible_connectors ?? [];
          const selectedIndex = connectors.findIndex((connector) => connector.id === progress?.stops[index]?.connector_id);
          return <DriverCard key={stop.station_id}>
          <ThemedText>{index + 1}. {station?.station_name ?? stop.station_id}</ThemedText>
          {selectedIndex >= 0 && <ThemedText>{connectorLabel(connectors[selectedIndex], selectedIndex)}</ThemedText>}
          {progress?.stops[index] && <ThemedText>{copy.stationSoc(
            distance.format(progress.stops[index].arrival_soc * 100),
            distance.format(progress.stops[index].departure_soc * 100))}</ThemedText>}
          <BaseButton secondary label={copy.moveStopUp} disabled={busy || index === 0} onPress={() => moveStop(index, -1)} />
          <BaseButton secondary label={copy.moveStopDown} disabled={busy || index === manual.length - 1} onPress={() => moveStop(index, 1)} />
          <BaseButton secondary label={copy.removeStop} disabled={busy}
            onPress={() => editStops(manual.filter((item) => item.station_id !== stop.station_id))} />
          {connectors.length > 1 && <BaseButton secondary label={copy.changeConnector} disabled={busy}
            onPress={() => setOpenStation(openStation === stop.station_id ? undefined : stop.station_id)} />}
          {openStation === stop.station_id && connectors.map((connector, connectorIndex) => (
            <BaseButton key={connector.id} secondary label={connectorLabel(connector, connectorIndex)}
              disabled={busy || connectorIndex === selectedIndex}
              onPress={() => editStops(manual.map((item, position) =>
                position === index ? { ...item, connector_id: connector.id } : item))} />
          ))}
        </DriverCard>;
        })}
        {selectable.filter((station) => !manual.some((stop) => stop.station_id === station.station_id)).map((station) => (
          <DriverCard key={station.station_id}>
            <BaseButton secondary label={station.station_name} disabled={busy || manual.length >= 5}
              onPress={() => editStops([...manual, { station_id: station.station_id }])} />
          </DriverCard>
        ))}
      </DriverCard>}
      {(previewMutation.isPending || progressMutation.isPending) && <ThemedText>{copy.calculating}</ThemedText>}
      {preview && !rejected && <DriverCard tone="subtle">
        <ThemedText type="subtitle">{copy.preview}</ThemedText>
        {!actions.manual && <TripRouteMap points={preview.polyline} stations={result.stations} stops={preview.stops} />}
        <ThemedText>{distance.format(preview.distance_km)} km · {distance.format(preview.estimated_minutes)} phút · {formatVnd(preview.cost_vnd)}</ThemedText>
        {preview.stops.map((stop, index) => <ThemedText key={index}>
          {index + 1}. {stop.station_name} · Pin {distance.format(stop.arrival_soc * 100)}% → {distance.format(stop.departure_soc * 100)}%
        </ThemedText>)}
        <ThemedText>Pin khi đến đích {distance.format(preview.destination_soc * 100)}%</ThemedText>
        {actions.save && (saved ? <ThemedText accessibilityLiveRegion="polite">{copy.saved}</ThemedText>
          : <BaseButton label={saving.isPending ? copy.savingTrip : copy.saveTrip} disabled={busy} onPress={save} />)}
      </DriverCard>}
    </>
  );
}

function RankedStationCard({ station, busy, direct, onDetails, onPreview }: {
  station: SuggestionStation;
  direct: boolean;
  busy: boolean;
  onDetails: () => void;
  onPreview?: () => void;
}) {
  const colors = Colors[useColorScheme()];
  const [expanded, setExpanded] = useState(false);
  const kilometers = direct ? station.geographic_distance_from_destination_km
    : station.total_distance_km ?? station.distance_from_origin_km;
  const metrics = [
    kilometers == null ? null : direct ? `Cách điểm đến khoảng ${distance.format(kilometers)} km`
      : `${distance.format(kilometers)} km`,
    station.drive_time_min == null ? null : `Lái ${distance.format(station.drive_time_min)} phút`,
    station.charge_time_min == null ? null : `Sạc ${distance.format(station.charge_time_min)} phút`,
    station.estimated_cost_vnd == null ? null : formatVnd(station.estimated_cost_vnd),
  ].filter(Boolean).join(' · ');
  return <DriverCard style={styles.rankedCard}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={`Thông số phương án ${station.station_name}`}
      onPress={() => setExpanded(!expanded)} style={styles.stationHeading}>
      {station.rank != null && <View style={[styles.rank, { backgroundColor: colors.success }]}>
        <ThemedText type="defaultSemiBold" style={[styles.caption, { color: colors.tint }]}>{station.rank}</ThemedText>
      </View>}
      <View style={styles.stationIdentity}>
        <ThemedText type="defaultSemiBold" style={styles.stationName}>{station.station_name}</ThemedText>
        {!!station.address && <ThemedText numberOfLines={expanded ? undefined : 1} style={[styles.caption, { color: colors.icon }]}>
          {station.address}
        </ThemedText>}
      </View>
      <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={colors.icon} />
    </Pressable>
    {!!metrics && <ThemedText style={styles.metrics}>{metrics}</ThemedText>}
    {expanded && <View style={[styles.expanded, { borderTopColor: colors.outline }]}>
      {station.energy_needed_kwh != null && <ThemedText style={styles.caption}>{copy.energyToCharge(distance.format(station.energy_needed_kwh))}</ThemedText>}
      {station.soc_on_arrival != null && station.soc_on_departure != null &&
        <ThemedText style={styles.caption}>{copy.stationSoc(distance.format(station.soc_on_arrival * 100), distance.format(station.soc_on_departure * 100))}</ThemedText>}
      {station.soc_at_destination != null &&
        <ThemedText style={styles.caption}>{copy.destinationSoc(distance.format(station.soc_at_destination * 100))}</ThemedText>}
    </View>}
    <View style={styles.cardActions}>
      <BaseButton secondary label="Chi tiết trạm" disabled={busy} onPress={onDetails} style={styles.compactAction} />
      {onPreview && <BaseButton secondary label="Xem trước" disabled={busy} onPress={onPreview} style={styles.compactAction} />}
    </View>
  </DriverCard>;
}

const styles = StyleSheet.create({
  overview: { padding: spacing.md },
  rankedList: { gap: spacing.sm },
  rankedCard: { padding: spacing.md, gap: spacing.xs },
  stationHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  stationIdentity: { flex: 1 },
  stationName: { lineHeight: 20 },
  caption: { fontSize: typography.caption, lineHeight: 17 },
  rank: { minWidth: 26, alignItems: 'center', borderRadius: radius.pill, padding: spacing.xs },
  metrics: { fontSize: typography.caption, lineHeight: 18 },
  expanded: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  cardActions: { flexDirection: 'row', gap: spacing.sm },
  compactAction: { flex: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
});
