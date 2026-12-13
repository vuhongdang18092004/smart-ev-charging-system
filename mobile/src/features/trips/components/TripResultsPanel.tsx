import { BottomSheetFlatList, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { openStationDirections } from '../../stations/utils/stationLocation';
import type { PreviewState } from '../hooks/useStationPreview';
import { StationPreviewDetails } from './StationPreviewDetails';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { radius, spacing, typography } from '@/src/constants/theme';
import { formatVnd } from '@/src/lib/formatVnd';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { SuggestionStation, TripPlanPreview, TripPlanProgress, TripProgressStop, TripStop, TripSuggestion } from '../types/tripWorkflow';
import { tripPlanActions } from '../utils/tripPlanActions';

const distance = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export type SheetContent = 'stations' | 'details' | 'itinerary' | 'preview';

export function TripResultsPanel({ automatic, result, content, selectedStationId, manual, progress, rejected, preview, saved,
  saving, busy, error, close, select, prepare, editStops, moveStop, save, restore, showPreview, showItinerary, showList, selectedConnectorId, chooseConnector }: {
  automatic?: PreviewState;
  result: TripSuggestion['result']; content: SheetContent; selectedStationId?: string;
  manual: TripProgressStop[]; progress?: TripPlanProgress; rejected?: TripPlanProgress; preview?: TripPlanPreview;
  saved: boolean; saving: boolean; busy: boolean; error: string; close: () => void; select: (id: string) => void;
  prepare: (stops: TripStop[]) => void; editStops: (stops: TripProgressStop[]) => void;
  moveStop: (index: number, offset: number) => void; save: () => void; restore: () => void; showPreview: () => void; showItinerary: () => void; showList: () => void;
  selectedConnectorId?: string; chooseConnector: (id?: string) => void;
}) {
  const colors = Colors[useColorScheme()];
  const router = useRouter();
  const [openStation, setOpenStation] = useState<string>();
  const actions = tripPlanActions(result.mode, preview?.source);
  const direct = result.mode === 'NO_CHARGE_REQUIRED';
  const details = content === 'details';
  const list = details || content === 'stations';
  const stations = result.corridor_stations.length ? result.corridor_stations : result.stations;
  const title = details ? 'Trạm đang xem' : content === 'itinerary' ? copy.manualStops
    : content === 'preview' ? copy.preview : 'Danh sách trạm (' + stations.length + ')';
  const selectable = result.corridor_stations ?? [];
  const connectorLabel = (connector: SuggestionStation['compatible_connectors'][number], index: number) =>
    [`Cổng ${index + 1}`, connector.code || connector.name, connector.current_type, connector.status,
      connector.connector_power_kw == null ? null : `${distance.format(connector.connector_power_kw)} kW`]
      .filter(Boolean).join(' · ');

  const status = <>
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {busy && <ThemedText>{saving ? copy.savingTrip : copy.calculating}</ThemedText>}
      {rejected && <>
        <ThemedText accessibilityRole="alert">{copy.stopUnreachable(rejected.blocked_station ?? '')}</ThemedText>
        <BaseButton secondary label={copy.backToAcceptedRoute} disabled={busy} onPress={restore} />
      </>}
      {list && stations.length === 0 &&
        <ThemedText>{direct ? copy.emptyDestination : copy.emptySuggestions}</ThemedText>}
      {list && preview && !actions.manual && (!preview.stops.length || preview.stops[0].station_id === selectedStationId) &&
        <BaseButton secondary label="Xem lại phương án đã tính" onPress={showPreview} />}
      {direct && list && <BaseButton secondary label={copy.directPreview} disabled={busy} onPress={() => prepare([])} />}
      {content === 'stations' && direct && !!stations.length && <ThemedText type="defaultSemiBold">{copy.destinationStations}</ThemedText>}
  </>;
  const station = details ? stations.find(item => item.station_id === selectedStationId) : undefined;
  const coordinates = station?.latitude != null && station.longitude != null
    ? { lat: station.latitude, lng: station.longitude } : undefined;
  const added = manual.some(stop => stop.station_id === selectedStationId);
  const single = result.mode === 'SINGLE_STOP_POSSIBLE';
  return <View style={styles.panel}>
    <View style={styles.stationHeading}>
      {details && <Pressable accessibilityRole="button" onPress={showList} hitSlop={8}>
        <ThemedText style={{ color: colors.tint }}>‹ Danh sách</ThemedText>
      </Pressable>}
      <ThemedText type="defaultSemiBold" numberOfLines={1} style={styles.stationIdentity}>{title}</ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Đóng bảng" onPress={close} hitSlop={10}>
        <Ionicons name="close" color={colors.text} size={24} />
      </Pressable>
    </View>
    {content === 'stations' ? <BottomSheetFlatList<SuggestionStation>
      data={stations} keyExtractor={item => item.station_id} extraData={selectedStationId}
      initialNumToRender={6} windowSize={5} contentContainerStyle={styles.rankedList}
      ListHeaderComponent={status}
      renderItem={({ item }) => <RankedStationCard station={item} direct={direct}
        added={manual.some(stop => stop.station_id === item.station_id)}
        selected={item.station_id === selectedStationId} onSelect={() => select(item.station_id)} />}
    /> : <BottomSheetScrollView key={content + (selectedStationId ?? '')} contentContainerStyle={styles.rankedList}>
      {status}
      {station && <>
        <RankedStationCard station={station} direct={direct} added={added} hideEstimate={!!automatic?.data || !!automatic?.error} />
        {automatic && <StationPreviewDetails state={automatic} summary={result.trip_summary} clear={close} />}
        {actions.manual && added && <BaseButton label="Quản lý điểm dừng" onPress={showItinerary} />}
        {actions.manual && !added && <BaseButton secondary={!!selectedConnectorId} label="Tự động chọn cổng"
          disabled={busy} onPress={() => chooseConnector()} />}
        {station.compatible_connectors.map((port, i) => (actions.manual && !added) || single
          ? <BaseButton key={port.id} secondary={(selectedConnectorId ?? (single ? station.recommended_connector?.id : undefined)) !== port.id} disabled={busy}
              label={connectorLabel(port, i)} onPress={() => chooseConnector(port.id)} />
          : <ThemedText key={port.id} style={styles.caption}>{connectorLabel(port, i)}</ThemedText>)}
        {actions.manual && !added && <BaseButton label="Thêm vào hành trình" disabled={busy || manual.length >= 5}
          onPress={() => editStops([...manual, { station_id: station.station_id, connector_id: selectedConnectorId }])} />}
        <View style={styles.cardActions}>
          <BaseButton secondary label="Chi tiết trạm" style={styles.compactAction}
            onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.station_id } })} />
          {result.mode === 'NEARBY' && coordinates &&
            <BaseButton secondary label="Chỉ đường" style={styles.compactAction}
              onPress={() => openStationDirections(coordinates)} />}
        </View>
      </>}
      {actions.manual && !list && <DriverCard>
        {!manual.length && <BaseButton label="Chọn trạm" onPress={showList} />}
        {progress && !preview && !rejected && <ThemedText>{copy.moreChargingNeeded}</ThemedText>}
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
              onPress={() => { setOpenStation(undefined); editStops(manual.map((item, position) =>
                position === index ? { ...item, connector_id: connector.id } : item)); }} />
          ))}
        </DriverCard>;
        })}
      </DriverCard>}
      {!list && preview && !rejected && <DriverCard tone="subtle">
        <ThemedText type="defaultSemiBold">Phương án đã được kiểm tra</ThemedText>
        <ThemedText>{distance.format(preview.distance_km)} km · {distance.format(preview.estimated_minutes)} phút · {formatVnd(preview.cost_vnd)}</ThemedText>
        {preview.stops.map((stop, index) => <ThemedText key={index}>
          {index + 1}. {stop.station_name} · Pin {distance.format(stop.arrival_soc * 100)}% → {distance.format(stop.departure_soc * 100)}%
        </ThemedText>)}
        <ThemedText>Pin khi đến đích {distance.format(preview.destination_soc * 100)}%</ThemedText>
        {actions.save && (saved ? <ThemedText accessibilityLiveRegion="polite">{copy.saved}</ThemedText>
          : <BaseButton label={saving ? copy.savingTrip : copy.saveTrip} disabled={busy} onPress={save} />)}
      </DriverCard>}
    </BottomSheetScrollView>}
  </View>;
}

function RankedStationCard({ station, direct, onSelect, added, selected, hideEstimate }: {
  station: SuggestionStation;
  direct: boolean;
  added: boolean;
  hideEstimate?: boolean;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const colors = Colors[useColorScheme()];
  const expanded = !onSelect;
  const ports = [
    station.price_per_kwh == null ? null : formatVnd(station.price_per_kwh) + '/kWh',
    station.effective_charging_power_kw == null ? null : distance.format(station.effective_charging_power_kw) + ' kW',
    station.compatible_connector_count == null ? null : station.compatible_connector_count + ' cổng tương thích',
    station.available_compatible_connector_count == null ? null : station.available_compatible_connector_count + ' đang rảnh',
  ].filter(Boolean).join(' · ');
  const kilometers = direct ? station.geographic_distance_from_destination_km
    : station.total_distance_km ?? station.distance_from_origin_km;
  const metrics = [
    kilometers == null ? null : direct ? `Cách điểm đến khoảng ${distance.format(kilometers)} km`
      : `${distance.format(kilometers)} km`,
    station.drive_time_min == null ? null : `Lái ${distance.format(station.drive_time_min)} phút`,
    station.charge_time_min == null ? null : `Sạc ${distance.format(station.charge_time_min)} phút`,
    station.estimated_cost_vnd == null ? null : formatVnd(station.estimated_cost_vnd),
  ].filter(Boolean).join(' · ');
  return <Pressable disabled={expanded} accessibilityRole={expanded ? undefined : 'button'}
    accessibilityState={{ selected }} onPress={onSelect}>
    <DriverCard style={[styles.rankedCard, selected && { borderColor: colors.tint }]}>
    <View style={styles.stationHeading}>
      {station.rank != null && <View style={[styles.rank, { backgroundColor: colors.success }]}>
        <ThemedText type="defaultSemiBold" style={[styles.caption, { color: colors.tint }]}>{station.rank}</ThemedText>
      </View>}
      <View style={styles.stationIdentity}>
        <ThemedText type="defaultSemiBold" style={styles.stationName}>{station.station_name}</ThemedText>
        {!!station.address && <ThemedText numberOfLines={expanded ? undefined : 1} style={[styles.caption, { color: colors.icon }]}>
          {station.address}
        </ThemedText>}
      </View>
      {added && <ThemedText style={[styles.caption, { color: colors.tint }]}>Đã thêm</ThemedText>}
      {!expanded && <Ionicons name="chevron-forward" size={16} color={colors.icon} />}
    </View>
    {!!ports && <ThemedText style={styles.caption}>{ports}</ThemedText>}
    {!hideEstimate && !!metrics && <ThemedText style={styles.metrics}>Ước tính · {metrics}</ThemedText>}
    {expanded && <View style={[styles.expanded, { borderTopColor: colors.outline }]}>
      {!!station.operator_name && <ThemedText>{station.operator_name}</ThemedText>}
      {!!station.operational_status && <ThemedText>Trạng thái · {station.operational_status}</ThemedText>}
      {station.distance_along_route_km != null && <ThemedText>Km {distance.format(station.distance_along_route_km)} trên tuyến gốc</ThemedText>}
      {!hideEstimate && station.detour_km != null && <ThemedText>Đi thêm khoảng {distance.format(station.detour_km)} km</ThemedText>}
      {station.wsm_score != null && <ThemedText>Điểm WSM · {station.wsm_score.toFixed(3)}</ThemedText>}
      {!hideEstimate && station.energy_needed_kwh != null && <ThemedText style={styles.caption}>{copy.energyToCharge(distance.format(station.energy_needed_kwh))}</ThemedText>}
      {!hideEstimate && station.soc_on_arrival != null && station.soc_on_departure != null &&
        <ThemedText style={styles.caption}>{copy.stationSoc(distance.format(station.soc_on_arrival * 100), distance.format(station.soc_on_departure * 100))}</ThemedText>}
      {!hideEstimate && station.soc_at_destination != null &&
        <ThemedText style={styles.caption}>{copy.destinationSoc(distance.format(station.soc_at_destination * 100))}</ThemedText>}
    </View>}
    </DriverCard>
  </Pressable>;
}

const styles = StyleSheet.create({
  panel: { flex: 1, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  rankedList: { gap: spacing.sm, paddingBottom: spacing.lg },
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
