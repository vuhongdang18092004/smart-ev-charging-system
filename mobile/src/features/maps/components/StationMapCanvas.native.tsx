import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, StyleSheet, View } from 'react-native';
import {
  Camera, type CameraRef, type MapViewRef, MarkerView, PointAnnotation,
} from '@vietmap/vietmap-gl-react-native';
import { radius } from '@/src/constants/theme';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';
import { VietMapSurface, type MapStatus, useAnnotationBitmap } from './VietMapSurface.native';
import { cameraBounds, type MapPoint, type MapRegion, sameRegion, viewportRegion } from '../utils/mapRegion';
import { countDiscovery, countRefresh } from '../utils/discoveryDiagnostics';
import { operatorMarkerLogoUrl } from '../utils/operatorMarkerLogo';
import type { StationMapCanvasProps } from './StationMapCanvas';

const vietnam = { latitude: 16, longitude: 106, latitudeDelta: 18, longitudeDelta: 18 };

export default memo(function StationMapCanvas(props: StationMapCanvasProps) {
  const colors = Colors[useColorScheme()];
  const [status, setStatus] = useState<MapStatus>('loading');
  const ready = status === 'ready';
  const { stations, selectedId, location, initialRegion, cameraTarget, onRegionStart, onRegionComplete, onSelect } = props;
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapViewRef>(null);
  const lastRegion = useRef<MapRegion | undefined>(undefined);
  const defaults = useMemo(() => ({ bounds: cameraBounds(initialRegion ?? vietnam) }), [initialRegion]);
  const points = useMemo(() => stations.filter(hasStationCoordinates), [stations]);
  const [lng, lat] = location ?? [];
  const previousIds = useRef<Set<string>>(new Set());
  useEffect(() => { countDiscovery('canvas'); });
  useEffect(() => {
    if (typeof __DEV__ === 'undefined' || !__DEV__) return;
    const ids = new Set(points.map(point => point.id));
    const previous = previousIds.current;
    countDiscovery('arrays');
    countDiscovery('added', points.filter(point => !previous.has(point.id)).length);
    countDiscovery('removed', [...previous].filter(id => !ids.has(id)).length);
    previousIds.current = ids;
    console.info('[Discovery] annotations requested', { valid: points.length, unique: ids.size });
  }, [points]);

  // Discovery only moves on explicit requests. A viewport query must never reset the camera.
  useEffect(() => {
    if (!ready || !camera.current) return;
    if (!initialRegion || !cameraTarget) return;
    countDiscovery('camera');
    const { ne, sw } = cameraBounds(cameraTarget);
    camera.current.fitBounds(ne, sw, 0, 500);
  }, [initialRegion, cameraTarget, ready]);

  useEffect(() => {
    if (initialRegion || !ready || !camera.current) return;
    const first = points[0];
    const longitude = lng ?? first?.lng;
    const latitude = lat ?? first?.lat;
    if (longitude == null || latitude == null) return;
    countDiscovery('camera');
    if (lng != null || points.every(p => p.lng === longitude && p.lat === latitude)) {
      const { ne, sw } = cameraBounds({ latitude, longitude, latitudeDelta: 0.035, longitudeDelta: 0.035 });
      camera.current.fitBounds(ne, sw, 0, 500);
    } else {
      const xs = points.map(p => p.lng);
      const ys = points.map(p => p.lat);
      camera.current.fitBounds([Math.max(...xs), Math.max(...ys)], [Math.min(...xs), Math.min(...ys)], 40, 500);
    }
  }, [initialRegion, ready, lng, lat, points]);

  const moving = useRef(false);
  const startMove = useCallback(() => {
    moving.current = true;
    onRegionStart?.();
  }, [onRegionStart]);

  const reportBounds = useCallback((bounds: number[][]) => {
    const region = viewportRegion(bounds);
    if (!region || (!moving.current && lastRegion.current && sameRegion(lastRegion.current, region))) return;
    moving.current = false;
    countDiscovery('idle');
    lastRegion.current = region;
    onRegionComplete?.(region);
  }, [onRegionComplete]);

  // Seed the viewport if native finished positioning before delivering region events.
  useEffect(() => {
    if (!ready || !map.current || !onRegionComplete) return;
    let cancelled = false;
    const previous = lastRegion.current;
    void map.current.getVisibleBounds().then(bounds => {
      if (!cancelled && !moving.current && lastRegion.current === previous) reportBounds(bounds);
    }).catch(() => undefined); // Subsequent region events still supply bounds.
    return () => { cancelled = true; };
  }, [ready, onRegionComplete, reportBounds]);

  return <VietMapSurface style={initialRegion ? StyleSheet.absoluteFill : styles.map}
    mapRef={map} onRegionStart={onRegionStart ? startMove : undefined} status={status} setStatus={setStatus} onBounds={onRegionComplete ? reportBounds : undefined}>
    <Camera ref={camera} defaultSettings={defaults} />
    {points.map(({ id, name, lat, lng, status, operator_logo_url }) => (
      <StationMarker key={id} id={id} name={name} latitude={lat} longitude={lng} selected={id === selectedId}
        logo={operator_logo_url} maintenance={status === 'maintenance'} custom={!!initialRegion} onSelect={onSelect} />
    ))}
    {location && <MarkerView coordinate={location} allowOverlap>
      <View pointerEvents="none" accessibilityLabel="Vị trí của tôi" style={[styles.gps, { backgroundColor: colors.tint }]} />
    </MarkerView>}
  </VietMapSurface>;
});

const StationMarker = memo(function StationMarker({ id, name, latitude, longitude, selected, maintenance, custom, logo,
  onSelect }: { latitude: number; longitude: number; id: string; name: string; selected: boolean; maintenance: boolean;
    custom: boolean; logo?: string | null; onSelect: StationMapCanvasProps['onSelect'] }) {
  const colors = Colors[useColorScheme()];
  const coordinate = useMemo<MapPoint>(() => [longitude, latitude], [latitude, longitude]);
  const accent = maintenance ? colors.warning : colors.tint;
  const backgroundColor = selected ? colors.tint : custom ? colors.surface : colors.danger;
  const borderColor = custom ? accent : colors.onTint;
  const iconColor = selected || !custom ? colors.onTint : accent;
  useEffect(() => { countDiscovery('marker'); });
  const [failedLogo, setFailedLogo] = useState<string>();
  const [loadedLogo, setLoadedLogo] = useState<string>();
  const logoUrl = operatorMarkerLogoUrl(logo);
  const showLogo = !!logoUrl && failedLogo !== logoUrl;
  const annotation = useAnnotationBitmap([backgroundColor, borderColor, iconColor, maintenance, custom, logo, showLogo, loadedLogo].join('|'), countRefresh);

  return <PointAnnotation ref={annotation} id={id} coordinate={coordinate} onSelected={() => onSelect(id)}>
    <View collapsable={false} accessibilityLabel={name} style={[styles.marker, { backgroundColor: showLogo ? '#ffffff' : backgroundColor, borderColor: showLogo ? colors.tint : borderColor }]}>
      {showLogo ? <>
        <Image key={logoUrl} source={{ uri: logoUrl!, cache: 'force-cache' }} resizeMode="contain" fadeDuration={0} style={styles.logo}
          onLoad={() => setLoadedLogo(logoUrl)} onError={() => setFailedLogo(logoUrl)} />
        <View style={styles.bolt}><Ionicons name="flash" size={10} color="#dc2626" /></View>
      </> : <Ionicons name={!custom ? 'location' : maintenance ? 'construct-outline' : 'flash-outline'} size={16} color={iconColor} />}
    </View>
  </PointAnnotation>;
});

const styles = StyleSheet.create({
  map: { width: '100%', height: 380 },
  marker: { width: 29, height: 29, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 21, height: 17 },
  bolt: { position: 'absolute', right: -5, top: -5, backgroundColor: 'white', borderRadius: 8 },
  gps: { width: 22, height: 22, borderRadius: radius.pill, borderWidth: 3, borderColor: '#fff' },
});
