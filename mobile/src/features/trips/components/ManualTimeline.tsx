import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatVnd } from '@/src/lib/formatVnd';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { Coordinates, SuggestionStation, TripPlanProgress, TripProgressStop, TripSuggestion } from '../types/tripWorkflow';

const distance = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const format = (n: number) => distance.format(n);
const percent = (n: number) => format(n * 100) + '%';
const point = (p?: Coordinates | null) => p ? [p.latitude.toFixed(5), p.longitude.toFixed(5)].join(', ') : '';
const drive = (km?: number, min?: number) => [
  km == null ? null : format(km) + ' km', min == null ? null : format(min) + ' phút lái',
].filter(Boolean).join(' · ');

export function RejectedLeg({ rejected }: { rejected: TripPlanProgress }) {
  const leg = rejected.last_leg;
  const from = rejected.stops[rejected.stops.length - 1]?.station_name ?? 'A';
  return <DriverCard tone="subtle">
    <ThemedText type="defaultSemiBold">{from} → {rejected.blocked_station}</ThemedText>
    <ThemedText accessibilityRole="alert">{copy.stopUnreachable(rejected.blocked_station ?? '')}</ThemedText>
    <ThemedText>Tầm chạy từ {from} · {format(rejected.remaining_range_km)} km</ThemedText>
    {leg && <>
      <ThemedText>Cần {format(leg.distance_km)} km · Vượt {format(leg.excess_km)} km</ThemedText>
      <ThemedText>{leg.arrival_soc == null ? 'Không đủ pin tới trạm' : 'Pin dự kiến ' + percent(leg.arrival_soc)}
        {' · Dự phòng ' + percent(leg.reserve_soc)}</ThemedText>
    </>}
  </DriverCard>;
}

export function ManualTimeline({ result, origin, destination, manual, progress, busy, moveStop, editStops, select,
  showList, connectorLabel }: {
  result: TripSuggestion['result']; origin?: Coordinates; destination?: Coordinates | null;
  manual: TripProgressStop[]; progress?: TripPlanProgress; busy: boolean;
  moveStop: (i: number, offset: number) => void; editStops: (stops: TripProgressStop[]) => void;
  select: (id: string) => void; showList: () => void;
  connectorLabel: (port: SuggestionStation['compatible_connectors'][number], i: number) => string;
}) {
  const [openStation, setOpenStation] = useState<string>();
  const colors = Colors[useColorScheme()];
  const summary = result.trip_summary;
  const last = progress?.last_leg;
  const finalLeg = progress ? drive(last?.distance_km, last?.driving_minutes)
    : drive(summary.direct_distance_km ?? undefined, summary.direct_drive_time_min ?? undefined);
  return <View style={[styles.track, { borderColor: colors.tint }]}>
    <ThemedText type="defaultSemiBold">A · Xuất phát</ThemedText>
    {!!origin && <ThemedText>{point(origin)}</ThemedText>}
    <ThemedText>{summary.initial_soc != null && 'Pin ' + percent(summary.initial_soc) + ' · '}
      Tầm chạy {format(summary.initial_range_km)} km</ThemedText>
    {manual.map((stop, index) => {
      const station = result.corridor_stations.find(item => item.station_id === stop.station_id);
      const connectors = station?.compatible_connectors ?? [];
      const verified = progress?.stops[index];
      const selectedIndex = connectors.findIndex(port => port.id === verified?.connector_id);
      return <View key={stop.station_id} style={styles.group}>
        {verified && <ThemedText style={{ color: colors.icon }}>↓ {drive(verified.distance_km, verified.driving_minutes)}</ThemedText>}
        <DriverCard>
          <Pressable accessibilityRole="button" onPress={() => select(stop.station_id)}>
            <ThemedText type="defaultSemiBold" style={{ color: colors.tint }}>
              {index + 1} · {verified?.station_name ?? station?.station_name}  ↗
            </ThemedText>
          </Pressable>
          {selectedIndex >= 0 && <ThemedText>{connectorLabel(connectors[selectedIndex], selectedIndex)}</ThemedText>}
          {verified && <>
            <ThemedText>Pin {percent(verified.arrival_soc)} → {percent(verified.departure_soc)}</ThemedText>
            <ThemedText>{[
              verified.power_kw == null ? null : format(verified.power_kw) + ' kW hiệu dụng',
              verified.energy_kwh == null ? null : format(verified.energy_kwh) + ' kWh',
              verified.charging_minutes == null ? null : format(verified.charging_minutes) + ' phút sạc',
              verified.cost_vnd == null ? null : formatVnd(verified.cost_vnd),
            ].filter(Boolean).join(' · ')}</ThemedText>
          </>}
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
        </DriverCard>
      </View>;
    })}
    {progress && <ThemedText>{copy.remainingRange(format(progress.remaining_range_km))}</ThemedText>}
    {!!finalLeg && <ThemedText style={{ color: colors.icon }}>↓ {finalLeg}</ThemedText>}
    <ThemedText type="defaultSemiBold">B · Điểm đến</ThemedText>
    {!!destination && <ThemedText>{point(destination)}</ThemedText>}
    {progress?.preview ? <ThemedText>Pin tại B · {percent(progress.preview.destination_soc)}</ThemedText>
      : <>
        <ThemedText>{copy.moreChargingNeeded}</ThemedText>
        {last && <ThemedText>Chặng cuối vượt tầm chạy {format(last.excess_km)} km</ThemedText>}
        {manual.length < 5 ? <BaseButton label="Chọn trạm tiếp theo" onPress={showList} />
          : <ThemedText>Đã đủ 5 điểm dừng. Hãy điều chỉnh các trạm đã chọn.</ThemedText>}
      </>}
  </View>;
}

const styles = StyleSheet.create({
  track: { marginLeft: 8, paddingLeft: 14, borderLeftWidth: 2, gap: 8 },
  group: { gap: 6 },
});
