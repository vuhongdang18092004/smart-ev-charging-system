import { useCallback } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { StationSummary, FavoriteButton } from '../components/StationCard';
import { ConnectorCard, StationMetrics } from '../components/ConnectorCard';
import { SectionHeader } from '@/src/components/base/SectionHeader';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { PreviewImage } from '@/src/components/base/PreviewImage';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { useApiResource } from '@/src/hooks/useApiResource';
import { StationReviews } from '../components/StationReviews';
import { stationService } from '../services/stationService';

import { useFavorites } from '@/src/features/favorites/hooks/useFavorites';
import { useAuth } from '@/src/providers/AuthProvider';
import { radius, spacing } from '@/src/constants/theme';
import { stationIdPattern } from '../utils/stationId';
import { hasStationCoordinates, openStationDirections, openStationLink } from '../utils/stationLocation';


export function StationDetailsScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { state } = useAuth();
  if (typeof id !== 'string' || !stationIdPattern.test(id)) {
    return <DriverScreen insetTop={false}><ThemedText>{DRIVER_COPY.invalidLink}</ThemedText></DriverScreen>;
  }
  return state.status === 'authenticated' ? <StationDetails id={id} userId={state.user.id} /> : null;
}

function StationDetails({ id, userId }: { id: string; userId: string }) {
  const router = useRouter();
  const { ids, busy, error, toggle, retry: retryFavorites } = useFavorites(userId);
  const saved = ids?.includes(id);
  const openFeedback = (mode: 'review' | 'report') =>
    router.push({ pathname: '/stations/[id]/feedback', params: { id, mode } });
  const load = useCallback((signal: AbortSignal) => stationService.detail(id, signal), [id]);
  const { resource, retry } = useApiResource(['station', id], load);
  if (resource.status !== 'ready') {
    return <DriverScreen insetTop={false}><DriverResults status={resource.status} retry={retry} /></DriverScreen>;
  }
  const { station, connectors } = resource.data;
  const orderedConnectors = [...connectors].sort((a, b) => portNumber(a.code) - portNumber(b.code));
  const images = [...station.images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order);
  const gallery = images.map((image) => ({ uri: image.url, label: image.caption ?? station.name }));
  const hours = station.is_24_7 ? DRIVER_COPY.alwaysOpen : station.opening_time && station.closing_time
    ? DRIVER_COPY.hours(station.opening_time, station.closing_time) : null;
  const phone = station.phone?.replace(/[^+\d]/g, '');
  return (
    <DriverScreen insetTop={false}>
      <DriverCard variant="hero" tone="energy">
        <StationSummary station={station} hero />
        <View style={styles.quickRow}>
          {hasStationCoordinates(station) && <BaseButton label="Chỉ đường" icon="navigate-outline" variant="primary"
            style={styles.grow} onPress={() => openStationDirections(station)} />}
          {phone && <BaseButton label={DRIVER_COPY.call} icon="call-outline" variant="outline" size="sm"
            onPress={() => openStationLink('tel:' + phone)} />}
          {ids && <FavoriteButton saved={!!saved} name={station.name} loading={busy} onPress={() => void toggle(id)} />}
        </View>
      </DriverCard>
      {!!error && <DriverResults status="error" message={error} retry={ids ? undefined : retryFavorites} />}
      {images.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.gallery}>
          {images.map((image, index) => <PreviewImage key={image.id} {...gallery[index]} style={styles.image}
            gallery={gallery} index={index} />)}
        </ScrollView>
      ) : null}
      <SectionHeader title="Tổng quan trạm" icon="analytics-outline" />
      <StationMetrics station={station} connectors={connectors} />
      <DriverCard density="compact" variant="flat">
        {hours && <ThemedText type="bodyStrong">{hours}</ThemedText>}
        <ThemedText type="body">{DRIVER_COPY.locations[station.location_type]} · {DRIVER_COPY.parking[station.parking_fee_type]}</ThemedText>
        <ThemedText type="label">{station.rating_count && Number.isFinite(station.avg_rating)
          ? DRIVER_COPY.rating(station.avg_rating, station.rating_count) : DRIVER_COPY.noRatings}</ThemedText>
      </DriverCard>
      <SectionHeader title={DRIVER_COPY.connectors} icon="hardware-chip-outline" />
      {!connectors.length && <DriverEmpty icon="flash-outline" message={DRIVER_COPY.emptyConnectors} />}
      {orderedConnectors.map((connector, index) => <ConnectorCard key={connector.id} connector={connector} index={index} />)}
      <StationReviews key={id} stationId={id} userId={userId} onWriteReview={() => openFeedback('review')} />
      <BaseButton label="Báo cáo sự cố trạm" icon="warning-outline" variant="destructiveSoft" onPress={() => openFeedback('report')} />
    </DriverScreen>
  );
}

const styles = StyleSheet.create({
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  grow: { flexGrow: 1, flexBasis: 130 },
  gallery: { gap: spacing.md },
  image: { width: 260, height: 160, borderRadius: radius.card },
});

function portNumber(code: string | null) {
  const match = code?.match(/(?:^#|[-#])([0-9]+)$/);
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER;
}
