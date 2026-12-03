import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { z } from 'zod';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { DriverResults } from '@/src/components/base/DriverResults';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { DiscoverySheet } from '../components/DiscoverySheet';
import { distanceKm, useViewportStations } from '../hooks/useViewportStations';

const scopeSchema = z.object({
  region: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
    latitudeDelta: z.number().positive(), longitudeDelta: z.number().positive() }),
  filters: z.object({ open: z.boolean(), maintenance: z.boolean(), always: z.boolean() }),
});
const options = [
  { id: 'distance', label: 'Khoảng cách gần nhất' },
  { id: 'price', label: 'Giá sạc rẻ nhất' },
  { id: 'power', label: 'Công suất sạc cao nhất' },
] as const;
type Sort = (typeof options)[number]['id'];
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function StationDiscoveryListScreen() {
  const { scope, location } = useLocalSearchParams<{ scope?: string; location?: string }>();
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  let value: unknown;
  try { value = scope ? JSON.parse(scope) : null; } catch { value = null; }
  const parsed = scopeSchema.safeParse(value);
  const point = location?.split(',').map(Number);
  return <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
    {!parsed.success ? <View style={styles.panel}>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/stations')}>
        <ThemedText>Quay về bản đồ trạm sạc</ThemedText>
      </Pressable>
    </View> : <StationList scope={parsed.data}
      position={point?.length === 2 && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? [point[0], point[1]] : undefined} />}
  </SafeAreaView>;
}

function StationList({ scope, position }: { scope: z.infer<typeof scopeSchema>; position?: [number, number] }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const query = useViewportStations(scope);
  const [sort, setSort] = useState<Sort>('distance');
  const [draft, setDraft] = useState<Sort>('distance');
  const [show, setShow] = useState(false);
  const rows = useMemo(() => (query.data?.stations ?? []).map((station) => ({
    station,
    distance: position ? distanceKm(position[1], position[0], station.lat, station.lng) : undefined,
  })).sort((a, b) => {
    const delta = sort === 'distance' && position ? (a.distance ?? Infinity) - (b.distance ?? Infinity)
      : sort === 'price' ? (a.station.price_per_kwh ?? Infinity) - (b.station.price_per_kwh ?? Infinity) : 0;
    return delta || a.station.name.localeCompare(b.station.name, 'vi') || a.station.id.localeCompare(b.station.id);
  }), [query.data, position, sort]);

  return <>
    <View style={[styles.header, { borderBottomColor: colors.outline }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại bản đồ" style={styles.icon}
        onPress={() => router.back()}><Ionicons name="arrow-back-outline" size={24} color={colors.text} /></Pressable>
      <ThemedText type="subtitle">Danh sách trạm</ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Sắp xếp" style={styles.icon}
        onPress={() => { setDraft(sort); setShow(true); }}><Ionicons name="swap-vertical-outline" size={24} color={colors.text} /></Pressable>
    </View>
    <View style={styles.panel}>
      <ThemedText>Hiển thị các trạm sạc trong vùng bản đồ bạn đang xem.</ThemedText>
      {query.isSuccess && !query.tooWide && <ThemedText type="defaultSemiBold">Tổng cộng {rows.length} trạm</ThemedText>}
      {sort === 'distance' && !position && <ThemedText>Chưa có vị trí hiện tại. Danh sách đang xếp theo tên.</ThemedText>}
    </View>
    {query.tooWide ? <View style={styles.panel}><ThemedText>Quay lại và phóng to bản đồ để tải đầy đủ trạm trong vùng.</ThemedText></View>
      : query.isError ? <View style={styles.panel}><DriverResults status="error" retry={() => void query.refetch()} /></View>
      : query.isPending ? <View style={styles.panel} accessibilityLabel="Đang tải trạm">
        {[0, 1, 2].map((key) => <View key={key} style={[styles.skeleton, { backgroundColor: colors.subtle }]} />)}
      </View> : <FlatList data={rows} keyExtractor={({ station }) => station.id}
        ItemSeparatorComponent={() => <View style={[styles.divider, { backgroundColor: colors.outline }]} />}
        ListEmptyComponent={<View style={styles.panel}><ThemedText>{query.data?.totalInViewport
          ? 'Không có trạm phù hợp bộ lọc.' : 'Không có trạm trong vùng bản đồ.'}</ThemedText></View>}
        renderItem={({ item: { station, distance } }) => <Pressable accessibilityRole="button"
          style={[styles.item, { backgroundColor: colors.surface }]}
          onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })}>
          <View style={[styles.bolt, { backgroundColor: colors.success }]}><Ionicons name="flash-outline" size={22} color={colors.tint} /></View>
          <View style={styles.grow}>
            <ThemedText type="defaultSemiBold">{station.name}</ThemedText>
            <ThemedText numberOfLines={2} style={{ color: colors.icon }}>{station.address}</ThemedText>
            <View style={styles.meta}>
              {distance != null && <ThemedText>{number.format(distance)} km · Đường chim bay</ThemedText>}
              {station.price_per_kwh != null && <ThemedText>{number.format(station.price_per_kwh)} đ/kWh</ThemedText>}
              {station.is_24_7 && <ThemedText style={{ color: colors.tint }}>24/7</ThemedText>}
              {station.status === 'maintenance' && <ThemedText style={{ color: colors.warning }}>Đang bảo trì</ThemedText>}
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.icon} />
        </Pressable>} />}
    <DiscoverySheet title="Sắp xếp" visible={show} close={() => setShow(false)}
      reset={() => setDraft('distance')} apply={() => { setSort(draft); setShow(false); }}>
      {options.map(({ id, label }) => <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: draft === id, disabled: id === 'power' }}
        disabled={id === 'power'} onPress={() => setDraft(id)} style={styles.option}>
        <Ionicons name={draft === id ? 'radio-button-on' : 'radio-button-off'} color={id === 'power' ? colors.icon : colors.tint} size={22} />
        <View style={styles.grow}><ThemedText>{label}</ThemedText>
          {id === 'power' && <ThemedText style={{ color: colors.icon }}>Danh sách chưa có công suất tối đa của trạm.</ThemedText>}
        </View>
      </Pressable>)}
    </DiscoverySheet>
  </>;
}

const styles = StyleSheet.create({
  root: { flex: 1 }, grow: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { height: sizing.touch, width: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  panel: { padding: spacing.lg, gap: spacing.sm },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  divider: { height: StyleSheet.hairlineWidth },
  bolt: { height: 40, width: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, marginTop: spacing.xs },
  skeleton: { height: 80, borderRadius: radius.card },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizing.touch },
});
