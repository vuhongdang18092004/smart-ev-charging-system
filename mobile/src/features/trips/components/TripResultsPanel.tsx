import { BottomSheetFlatList, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import { openStationDirections } from '../../stations/utils/stationLocation';
import type { PreviewState } from '../hooks/useStationPreview';
import { StationPreviewDetails } from './StationPreviewDetails';
import { useQueryClient } from '@tanstack/react-query';
import { candidateOrder, type Estimate, type Estimates } from '../utils/manualStations';
import { ManualTimeline, RejectedLeg } from './ManualTimeline';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { JourneyMetrics } from './JourneyMetrics';
import { IconButton } from '@/src/components/base/IconButton';
import { MetricTile } from '@/src/components/base/MetricTile';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { spacing } from '@/src/constants/theme';
import { formatVnd } from '@/src/lib/formatVnd';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { Coordinates, SuggestionStation, TripPlanPreview, TripPlanProgress, TripProgressStop, TripStop, TripSuggestion } from '../types/tripWorkflow';
import { tripPlanActions } from '../utils/tripPlanActions';

const distance = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
export type SheetContent = 'stations' | 'details' | 'itinerary' | 'preview';

export function TripResultsPanel({ pendingLabel, clearStation, verifying, estimates, planExpired, sessionExpired, origin, destination, automatic, result, content, selectedStationId, manual, progress, rejected, preview, saved,
  saving, busy, error, close, select, prepare, editStops, moveStop, save, restore, showPreview, showItinerary, showList, canRecalculate }: {
  pendingLabel?: string;
  clearStation: () => void; verifying: boolean;
  estimates?: Estimates; planExpired?: boolean; sessionExpired?: boolean;
  origin?: Coordinates; destination?: Coordinates | null;
  automatic?: PreviewState;
  result: TripSuggestion['result']; content: SheetContent; selectedStationId?: string;
  manual: TripProgressStop[]; progress?: TripPlanProgress; rejected?: TripPlanProgress; preview?: TripPlanPreview;
  saved: boolean; saving: boolean; busy: boolean; error: string; close: () => void; select: (id: string) => void;
  prepare: (stops: TripStop[]) => void; editStops: (stops: TripProgressStop[]) => void;
  moveStop: (index: number, offset: number) => void; save: () => void; restore: () => void; showPreview: () => void; showItinerary: () => void; showList: () => void;
  canRecalculate: boolean;
}) {
  const colors = Colors[useColorScheme()];
  const router = useRouter();
  const cache = useQueryClient();
  const actions = tripPlanActions(result.mode, preview?.source);
  const direct = result.mode === 'NO_CHARGE_REQUIRED';
  const details = content === 'details';
  const list = details || content === 'stations';
  const stations = result.corridor_stations.length ? result.corridor_stations : result.stations;
  const ordered = useMemo(() => candidateOrder(stations, estimates), [stations, estimates]);
  const title = details ? 'Trạm đang xem' : content === 'itinerary' ? copy.manualStops
    : content === 'preview' ? copy.preview : 'Danh sách trạm (' + stations.length + ')';
  const connectorLabel = (connector: SuggestionStation['compatible_connectors'][number], index: number) =>
    [`Cổng ${index + 1}`, connector.code || connector.name, connector.current_type,
      connector.status && DRIVER_COPY.connectorStatuses[connector.status as keyof typeof DRIVER_COPY.connectorStatuses],
      connector.connector_power_kw == null ? null : `${distance.format(connector.connector_power_kw)} kW`]
      .filter(Boolean).join(' · ');

  const added = manual.some(stop => stop.station_id === selectedStationId);
  const recalculate = actions.manual && canRecalculate && !sessionExpired && manual.length > 0 && (
    <BaseButton variant="outline" size="sm" label="Tính lại cổng phù hợp" disabled={busy} onPress={() => Alert.alert(
      'Tính lại cổng phù hợp?',
      'Hệ thống sẽ chọn lại cổng cho tất cả trạm trong hành trình đã chấp nhận. Thay đổi vừa bị từ chối sẽ không được áp dụng.',
      [{ text: 'Hủy', style: 'cancel' }, { text: 'Tính lại', onPress: () =>
        editStops(manual.map(({ station_id }) => ({ station_id }))) }],
    )} />
  );
  const status = <View style={styles.stack}>
      {!(actions.manual && details && !added) && !!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
      {(!details || added) && recalculate}
      {busy && !verifying && <View accessibilityLiveRegion="polite">
        <StatusBadge icon="hourglass-outline" tone="info" label={saving ? copy.savingTrip : actions.manual ? pendingLabel ?? 'Đang xác minh các chặng…' : copy.calculating} />
      </View>}
      {actions.manual && !saved && sessionExpired && (!details || added) && <ThemedText accessibilityRole="alert">
        Phiên gợi ý đã hết hạn. Hãy tạo gợi ý mới để thay đổi hành trình.
      </ThemedText>}
      {actions.manual && content === 'stations' && stations.length > 0 && <ThemedText type="caption">
        Chọn trạm dọc tuyến theo thứ tự muốn đến. Khoảng cách đường bộ chỉ được kiểm tra khi thêm trạm.
      </ThemedText>}
      {rejected && <>
        <RejectedLeg rejected={rejected} />
        <BaseButton secondary label={copy.backToAcceptedRoute} disabled={busy} onPress={restore} />
      </>}
      {list && stations.length === 0 &&
        <DriverCard variant="flat" density="compact">
          <StatusBadge icon="search-outline" label="Chưa có trạm phù hợp" />
          <ThemedText type="body">{direct ? copy.emptyDestination : result.mode === 'INSUFFICIENT_INITIAL_RANGE'
            ? copy.insufficient : result.mode === 'NO_FEASIBLE_SINGLE_STOP' ? copy.noSingleStop : copy.emptySuggestions}</ThemedText>
        </DriverCard>}
      {list && preview && !actions.manual && (!preview.stops.length || preview.stops[0].station_id === selectedStationId) &&
        <BaseButton secondary label="Xem lại phương án đã tính" onPress={showPreview} />}
      {direct && list && sessionExpired && <ThemedText accessibilityRole="alert">{copy.previewExpired}</ThemedText>}
      {direct && list && <BaseButton secondary label={copy.directPreview} disabled={busy || !!sessionExpired} onPress={() => prepare([])} />}
      {content === 'stations' && direct && !!stations.length && <ThemedText type="defaultSemiBold">{copy.destinationStations}</ThemedText>}
  </View>;
  const station = details ? stations.find(item => item.station_id === selectedStationId) : undefined;
  const coordinates = station?.latitude != null && station.longitude != null
    ? { lat: station.latitude, lng: station.longitude } : undefined;
  const single = result.mode === 'SINGLE_STOP_POSSIBLE';
  const reference = station?.compatible_connectors.find(port => port.id === station.recommended_connector?.id);
  return <View style={styles.panel}>
    <View style={styles.stationHeading}>
      {details && <IconButton icon="chevron-back" accessibilityLabel="Danh sách" onPress={showList} />}
      <ThemedText type="cardTitle" style={styles.stationIdentity}>{title}</ThemedText>
      <IconButton icon="close" accessibilityLabel="Đóng bảng" onPress={close} />
    </View>
    {content === 'stations' ? <BottomSheetFlatList<SuggestionStation>
      style={styles.scroll} data={ordered} keyExtractor={item => item.station_id} extraData={selectedStationId}
      initialNumToRender={6} windowSize={5} contentContainerStyle={styles.rankedList}
      ListHeaderComponent={status}
      renderItem={({ item }) => <RankedStationCard station={item} estimate={estimates?.get(item.station_id)} direct={direct}
        added={manual.some(stop => stop.station_id === item.station_id)}
        selected={item.station_id === selectedStationId} onSelect={() => select(item.station_id)} />}
    /> : <BottomSheetScrollView style={styles.scroll} key={content + (selectedStationId ?? '')} contentContainerStyle={styles.rankedList}>
      {status}
      {station && <>
        <RankedStationCard station={station} estimate={estimates?.get(station.station_id)} direct={direct} added={added} hideEstimate={!!automatic?.data || !!automatic?.error} />
        {!actions.manual && automatic && <StationPreviewDetails state={automatic} summary={result.trip_summary} clear={clearStation} />}
        {actions.manual && added && <BaseButton label="Quản lý điểm dừng" onPress={showItinerary} />}
        {actions.manual ? <>
          <ThemedText type="caption">{[...new Set(station.compatible_connectors.map(port =>
            [port.code || port.name, port.current_type, port.connector_power_kw == null ? null :
              distance.format(port.connector_power_kw) + ' kW danh định'].filter(Boolean).join(' · ')))].join(' / ')}</ThemedText>
          <ThemedText type="caption">Hệ thống tự chọn cổng để ước tính thời gian sạc. Tình trạng cổng có thể thay đổi khi bạn đến trạm.</ThemedText>
        </> : single ? reference && <ThemedText type="caption">
          Cổng tham chiếu · {[reference.code || reference.name, reference.current_type].filter(Boolean).join(' · ')}
        </ThemedText> : station.compatible_connectors.map((port, i) =>
          <ThemedText key={port.id} type="caption">{connectorLabel(port, i)}</ThemedText>)}
        {actions.manual && !added && <ThemedText>{manual.length >= 5 ? "Đã đủ 5 điểm dừng" : "Chưa thêm vào hành trình"}</ThemedText>}
        <View style={styles.cardActions}>
          <BaseButton variant="outline" icon="information-circle-outline" size="sm" label="Chi tiết trạm" style={styles.compactAction}
            onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.station_id } })} />
          {result.mode === 'NEARBY' && coordinates &&
            <BaseButton variant="soft" icon="navigate-outline" size="sm" label="Chỉ đường" style={styles.compactAction}
              onPress={() => openStationDirections(coordinates)} />}
        </View>
      </>}
      {actions.manual && !list && <>
        <StatusBadge tone="ai" icon="git-branch-outline" label={manual.length
          ? 'Phương án đã chấp nhận · ' + manual.length + '/5 điểm dừng' : 'Đang lập hành trình · 0/5 điểm dừng'} />
        <ManualTimeline expired={planExpired && !saved} {...{ result, origin, destination, manual, progress, busy, moveStop, editStops, select, showList }} />
      </>}
      {!list && preview && !rejected && <DriverCard density="compact">
        <StatusBadge icon={planExpired && !saved ? 'time-outline' : 'checkmark-circle'}
          tone={planExpired && !saved ? 'warning' : 'success'}
          label={planExpired && !saved ? 'Kết quả đã hết hiệu lực' : 'Hành trình đã xác minh'} />
        <JourneyMetrics plan={preview} />
        {!actions.manual && preview.stops.map((stop, index) => <ThemedText key={index}>
          {index + 1}. {stop.station_name} · Pin {distance.format(stop.arrival_soc * 100)}% → {distance.format(stop.departure_soc * 100)}%
        </ThemedText>)}
        {actions.save && (saved ? <>
          <View accessibilityLiveRegion="polite"><StatusBadge tone="success" icon="bookmark" label={copy.saved} /></View>
          <BaseButton secondary label="Xem hành trình đã lưu" onPress={() => {
            void cache.invalidateQueries({ queryKey: ['saved-trips'] });
            router.push('/saved-trips');
          }} />
        </> : planExpired ? <>
          {!sessionExpired && <BaseButton label="Xác minh lại hành trình" disabled={busy} onPress={() => editStops(manual)} />}
        </>
          : <BaseButton variant="primary" icon="bookmark-outline" loading={saving} label={saving ? copy.savingTrip : copy.saveTrip} disabled={busy} onPress={save} />)}
      </DriverCard>}
    </BottomSheetScrollView>}
    {station && actions.manual && !added && <View style={styles.footer}>
      {!!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }} type="caption">{error}</ThemedText>}
      {sessionExpired && !error && <ThemedText type="caption">Phiên đã hết hạn. Hãy tạo gợi ý mới.</ThemedText>}
      {recalculate}
      <BaseButton variant="primary" size="sm" icon="add-circle-outline" loading={verifying} label={verifying ? 'Đang xác minh chặng...' : 'Thêm trạm vào hành trình'}
        disabled={busy || sessionExpired || manual.length >= 5}
        onPress={() => editStops([...manual, { station_id: station.station_id }])} />
    </View>}
  </View>;
}

function RankedStationCard({ estimate, station, direct, onSelect, added, selected, hideEstimate }: {
  estimate?: Estimate;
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
    station.effective_charging_power_kw == null ? null : distance.format(station.effective_charging_power_kw) + ' kW hiệu dụng',
    station.compatible_connector_count == null ? null : station.compatible_connector_count + ' cổng tương thích',
    station.available_compatible_connector_count == null ? null : station.available_compatible_connector_count + ' đang rảnh',
  ].filter(Boolean).join(' · ');
  const kilometers = direct ? station.geographic_distance_from_destination_km
    : station.total_distance_km ?? station.distance_from_origin_km;
  const status = station.operational_status;
  const recommended = station.compatible_connectors.find(port => port.id === station.recommended_connector?.id);
  const card = <DriverCard density="compact" variant={selected ? 'selected' : 'outlined'}>
    <View style={styles.stationHeading}>
      {station.rank != null && <StatusBadge tone="brand" label={'#' + station.rank} />}
      <View style={styles.stationIdentity}>
        <ThemedText type="cardTitle">{station.station_name}</ThemedText>
        {!!station.address && <ThemedText type="caption" numberOfLines={expanded ? undefined : 2}
          style={{ color: colors.textSecondary }}>{station.address}</ThemedText>}
      </View>
      {!expanded && <Ionicons name="chevron-forward" size={18} color={colors.icon} />}
    </View>
    <View style={styles.cardActions}>
      {added && <StatusBadge compact icon="checkmark-circle" tone="ai" label="Đã thêm" />}
      {selected && <StatusBadge compact tone="selected" label="Đang chọn" />}
      {!!status && <StatusBadge compact tone={status === 'open' ? 'success' : 'neutral'}
        label={DRIVER_COPY.stationStatuses[status as keyof typeof DRIVER_COPY.stationStatuses] ?? DRIVER_COPY.unknownStatus} />}
      {!!station.operator_name && <ThemedText type="caption" style={{ flexShrink: 1 }}>{station.operator_name}</ThemedText>}
    </View>
    {estimate && <>
      <StatusBadge compact icon="navigate-outline" tone={estimate.state === 'far' ? 'warning' : 'info'}
        label={estimate.state === 'unknown' ? 'Chưa đủ dữ liệu ước tính'
          : estimate.state === 'near' ? 'Trong tầm ước tính' : 'Có thể vượt tầm'} />
      {estimate.km != null && <ThemedText type="caption">{distance.format(estimate.km)} km đường chim bay từ {estimate.from} · Chưa xác minh đường bộ</ThemedText>}
    </>}
    {!!ports && <ThemedText type="caption">{ports}</ThemedText>}
    {!expanded && recommended && <ThemedText type="label">Cổng đề xuất · {recommended.code || recommended.name}</ThemedText>}
    {!hideEstimate && <>
      {direct && kilometers != null && <ThemedText type="label">{'Cách điểm đến khoảng ' + distance.format(kilometers) + ' km đường chim bay'}</ThemedText>}
      <View style={styles.cardActions}>
        {!direct && kilometers != null && <MetricTile density="compact" icon="map-outline" tone="info"
          label={station.total_distance_km != null ? 'Tổng đường đi' : 'Đến trạm'} value={distance.format(kilometers)} unit="km" />}
        {station.charge_time_min != null && <MetricTile density="compact" icon="flash-outline" tone="warning"
          label="Sạc" value={distance.format(station.charge_time_min)} unit="phút" />}
        {station.estimated_cost_vnd != null && <MetricTile density="compact" icon="wallet-outline" tone="brand"
          label="Chi phí sạc dự kiến" value={formatVnd(station.estimated_cost_vnd)} />}
      </View>
      {station.drive_time_min != null && <ThemedText type="caption">{copy.driveTime(distance.format(station.drive_time_min))}</ThemedText>}
    </>}
    {expanded && <View style={[styles.expanded, { borderTopColor: colors.outline }]}>
      {station.distance_along_route_km != null && <ThemedText>Km {distance.format(station.distance_along_route_km)} trên tuyến gốc</ThemedText>}
      {!hideEstimate && station.detour_km != null && <ThemedText>Đi thêm khoảng {distance.format(station.detour_km)} km</ThemedText>}
      {station.wsm_score != null && <ThemedText>Điểm WSM · {station.wsm_score.toFixed(3)}</ThemedText>}
      {!hideEstimate && station.energy_needed_kwh != null && <ThemedText type="caption">{copy.energyToCharge(distance.format(station.energy_needed_kwh))}</ThemedText>}
      {!hideEstimate && station.soc_on_arrival != null && station.soc_on_departure != null &&
        <ThemedText type="caption">{copy.stationSoc(distance.format(station.soc_on_arrival * 100), distance.format(station.soc_on_departure * 100))}</ThemedText>}
      {!hideEstimate && station.soc_at_destination != null &&
        <ThemedText type="caption">{copy.destinationSoc(distance.format(station.soc_at_destination * 100))}</ThemedText>}
    </View>}
  </DriverCard>;
  return expanded ? card : <Pressable accessibilityRole="button"
    accessibilityState={{ selected }} onPress={onSelect}>{card}</Pressable>;
}

const styles = StyleSheet.create({
  panel: { flex: 1, paddingHorizontal: spacing.md, paddingBottom: spacing.sm },
  scroll: { flex: 1, minHeight: 0 },
  footer: { flexShrink: 0, paddingTop: spacing.sm, gap: spacing.xs },
  rankedList: { gap: spacing.sm, paddingBottom: spacing.lg },
  stack: { gap: spacing.sm },
  stationHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  stationIdentity: { flex: 1 },
  expanded: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.xs },
  cardActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  compactAction: { flexGrow: 1, flexBasis: 140, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
});
