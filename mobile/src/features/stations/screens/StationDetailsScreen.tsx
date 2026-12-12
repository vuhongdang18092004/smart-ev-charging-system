import { useCallback } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverResults } from '@/src/components/base/DriverResults';
import { PreviewImage } from '@/src/components/base/PreviewImage';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { useApiResource } from '@/src/hooks/useApiResource';
import { StationReviews } from '../components/StationReviews';
import { stationService } from '../services/stationService';
import { formatStationPrice } from '../utils/stationPrice';

import { useFavorites } from '@/src/features/favorites/hooks/useFavorites';
import { useAuth } from '@/src/providers/AuthProvider';
import { radius, spacing } from '@/src/constants/theme';
import { stationIdPattern } from '../utils/stationId';
import { hasStationCoordinates, openStationDirections, openStationLink } from '../utils/stationLocation';

function statusLabel(labels: Readonly<Record<string, string>>, status: string) {
  return Object.hasOwn(labels, status) ? labels[status] : DRIVER_COPY.unknownStatus;
}

export function StationDetailsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state } = useAuth();
  if (typeof id !== 'string' || !stationIdPattern.test(id)) {
    return <DriverScreen insetTop={false} title={DRIVER_COPY.stationDetail}><ThemedText>{DRIVER_COPY.invalidLink}</ThemedText></DriverScreen>;
  }
  return state.status === 'authenticated' ? <StationDetails id={id} userId={state.user.id} /> : null;
}

function StationDetails({ id, userId }: { id: string; userId: string }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const { ids, busy, error, toggle, retry: retryFavorites } = useFavorites(userId);
  const saved = ids?.includes(id);
  const openFeedback = (mode: 'review' | 'report') =>
    router.push({ pathname: '/stations/[id]/feedback', params: { id, mode } });
  const load = useCallback((signal: AbortSignal) => stationService.detail(id, signal), [id]);
  const { resource, retry } = useApiResource(['station', id], load);
  if (resource.status !== 'ready') {
    return <DriverScreen insetTop={false} title={DRIVER_COPY.stationDetail}><DriverResults status={resource.status} retry={retry} /></DriverScreen>;
  }
  const { station, connectors } = resource.data;
  const images = [...station.images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
  const gallery = images.map((image) => ({ uri: image.url, label: image.caption ?? station.name }));
  const hours = station.is_24_7 ? DRIVER_COPY.alwaysOpen : station.opening_time && station.closing_time
    ? DRIVER_COPY.hours(station.opening_time, station.closing_time) : null;
  const phone = station.phone?.replace(/[^+\d]/g, '');
  return (
    <DriverScreen insetTop={false} title={station.name} description={station.address}>
      {images.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.gallery}>
          {images.map((image, index) => <PreviewImage key={image.id} {...gallery[index]} style={styles.image}
            gallery={gallery} index={index} />)}
        </ScrollView>
      ) : null}
      <DriverCard>
        <View style={styles.statusRow}>
          <View style={[styles.badge, { backgroundColor: station.status === 'open' ? colors.success : colors.subtle }]}>
            <ThemedText type="defaultSemiBold" style={{ color: station.status === 'open' ? colors.tint : colors.text }}>
              {statusLabel(DRIVER_COPY.stationStatuses, station.status)}
            </ThemedText>
          </View>
          <ThemedText type="subtitle" style={{ color: colors.tint }}>
            {station.price_per_kwh == null ? DRIVER_COPY.unknownPrice : formatStationPrice(station.price_per_kwh)}
          </ThemedText>
        </View>
        {hours ? <ThemedText style={{ color: colors.icon }}>{hours}</ThemedText> : null}
        <ThemedText style={{ color: colors.icon }}>{DRIVER_COPY.locations[station.location_type]} · {DRIVER_COPY.parking[station.parking_fee_type]}</ThemedText>
        <View style={styles.metrics}>
          <ThemedText type="defaultSemiBold">{connectors.length} cổng sạc</ThemedText>
          <ThemedText style={{ color: colors.icon }}>·</ThemedText>
          <ThemedText>{station.rating_count ? DRIVER_COPY.rating(station.avg_rating, station.rating_count) : DRIVER_COPY.noRatings}</ThemedText>
        </View>
      </DriverCard>
      <View style={styles.quickRow}>
        {hasStationCoordinates(station) && <BaseButton label="Chỉ đường" icon="navigate-outline" style={styles.grow}
          onPress={() => openStationDirections(station)} />}
        {phone && <BaseButton label={DRIVER_COPY.call} icon="call-outline" secondary style={styles.grow}
          onPress={() => openStationLink('tel:' + phone)} />}
      </View>
      {ids && <BaseButton label={saved ? 'Bỏ yêu thích' : 'Thêm vào yêu thích'} secondary
        icon={saved ? 'heart' : 'heart-outline'} disabled={busy} onPress={() => void toggle(id)} />}
      {error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {error && !ids && <BaseButton label="Thử tải danh sách yêu thích" secondary onPress={retryFavorites} />}
      <ThemedText type="subtitle">{DRIVER_COPY.connectors}</ThemedText>
      {connectors.length === 0 ? <ThemedText>{DRIVER_COPY.emptyConnectors}</ThemedText> : null}
      {connectors.map((connector, index) => (
        <DriverCard key={connector.id} tone="subtle">
          <View style={styles.connectorRow}>
            <View style={styles.grow}>
              <ThemedText type="defaultSemiBold">{connector.code || DRIVER_COPY.unnamedConnector(index + 1)}</ThemedText>
              <ThemedText style={{ color: colors.icon }}>{statusLabel(DRIVER_COPY.connectorStatuses, connector.status)}</ThemedText>
            </View>
            <View style={[styles.powerBadge, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
              <ThemedText type="defaultSemiBold" style={{ color: colors.tint }}>
                {connector.power_kw == null ? DRIVER_COPY.unknownPower : DRIVER_COPY.power(connector.power_kw)}
              </ThemedText>
            </View>
          </View>
        </DriverCard>
      ))}
      <StationReviews key={id} stationId={id} userId={userId} onWriteReview={() => openFeedback('review')} />
      <BaseButton label="Báo cáo sự cố trạm" icon="warning-outline" destructive onPress={() => openFeedback('report')} />
    </DriverScreen>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  badge: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  quickRow: { flexDirection: 'row', gap: spacing.sm },
  grow: { flex: 1 },
  connectorRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  powerBadge: { borderRadius: radius.control, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2 },
  gallery: { gap: spacing.md },
  image: { width: 260, height: 160, borderRadius: radius.card },
});
