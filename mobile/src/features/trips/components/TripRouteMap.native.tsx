import Ionicons from '@expo/vector-icons/Ionicons';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Image, PixelRatio, Platform, StyleSheet, Text, View } from 'react-native';
import { Camera, type CameraRef, LineLayer, MarkerView, PointAnnotation, ShapeSource } from '@vietmap/vietmap-gl-react-native';
import { operatorMarkerLogoUrl } from '@/src/features/maps/utils/operatorMarkerLogo';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { VietMapSurface, type MapStatus, useAnnotationBitmap } from '../../maps/components/VietMapSurface.native';
import { tripMapGeometry, tripPath } from '../utils/tripMapGeometry';
import type { TripRouteMapProps } from './TripRouteMap';

export const TripRouteMap = memo(function TripRouteMap(props: TripRouteMapProps) {
  const { points, estimates, extension, previewStationId, reachable, beyondReserve, stations, stops, origin, destination, rejectedStationId, pendingStationId } = props;
  const path = useMemo(() => tripPath({ points, extension, reachable, beyondReserve }),
    [points, extension, reachable, beyondReserve]);
  const geometry = useMemo(() => tripMapGeometry({
    points, estimates, extension, previewStationId, reachable, beyondReserve, stations, stops, origin, destination, rejectedStationId, pendingStationId,
  }, path), [path, points, estimates, extension, previewStationId, reachable, beyondReserve, stations, stops, origin, destination, rejectedStationId, pendingStationId]);
  if (!geometry) return null;
  return <RouteCanvas geometry={geometry} {...props} />;
});

type Geometry = NonNullable<ReturnType<typeof tripMapGeometry>>;

function RouteCanvas({ geometry, rejectedStationId, previewStationId, selectedStationId, onSelect, location, command, compact, cameraPaused, topPadding, bottomPadding = 0 }:
  TripRouteMapProps & { geometry: Geometry }) {
  const colors = Colors[useColorScheme()];
  const camera = useRef<CameraRef>(null);
  const [status, setStatus] = useState<MapStatus>('loading');
  const { west, east, south, north, markers, lines, blockedBounds } = geometry;
  const applied = useRef<TripRouteMapProps['command'] | null>(null);
  const [height, setHeight] = useState(0);
  const [defaults] = useState(() => ({ centerCoordinate: [(west + east) / 2, (south + north) / 2], zoomLevel: 12 }));

  useEffect(() => {
    if (status !== 'ready') {
      applied.current = null;
      return;
    }
    if (cameraPaused || !camera.current || !height || topPadding == null) return;
    if (applied.current === command || command?.target === 'hold') return;
    const available = Math.max(0, height - bottomPadding);
    // CameraStop.java converts padding with scaledDensity instead of density.
    const scale = Platform.OS === 'android' ? PixelRatio.getFontScale() : 1;
    const paddingTop = Math.round(Math.min(topPadding + 20, available * 0.46) / scale);
    const paddingBottom = Math.round((bottomPadding + Math.min(compact ? 96 : 48, available * 0.38)) / scale);
    const focus = command?.target === 'blocked' ? markers.find(item => item.id === rejectedStationId)?.coordinate
      : command?.target === 'location' ? location : command?.target === 'station'
      ? markers.find(item => item.id === selectedStationId)?.coordinate : undefined;
    const duration = command ? 300 : 0;
    // Wait for the panel and summary layout before committing a one-shot camera command.
    const frame = requestAnimationFrame(() => {
      if (!camera.current) return;
      if (command?.target === 'blocked' && blockedBounds &&
        (blockedBounds.west !== blockedBounds.east || blockedBounds.north !== blockedBounds.south)) {
        camera.current.fitBounds([blockedBounds.east, blockedBounds.north], [blockedBounds.west, blockedBounds.south],
          [paddingTop, 72, paddingBottom, 28], duration);
      } else if (focus || (east === west && north === south)) {
        camera.current.setCamera({ centerCoordinate: focus ?? [west, south], zoomLevel: 15,
          padding: { paddingTop, paddingBottom, paddingLeft: 24, paddingRight: 68 }, animationDuration: duration });
      } else {
        camera.current.fitBounds([east, north], [west, south], [paddingTop, 72, paddingBottom, 28], duration);
      }
      applied.current = command;
    });
    return () => cancelAnimationFrame(frame);
  }, [status, east, west, north, south, command, markers, blockedBounds, rejectedStationId, selectedStationId, location, topPadding, bottomPadding, height, compact, cameraPaused]);

  return <View style={StyleSheet.absoluteFill} onLayout={event => setHeight(event.nativeEvent.layout.height)}>
    <VietMapSurface ornamentBottom={bottomPadding + 8} style={StyleSheet.absoluteFill} status={status} setStatus={setStatus}>
      <Camera ref={camera} defaultSettings={defaults} />
      {lines.map(({ id, shape }) => (
        <ShapeSource key={id} id={'trip-' + id} shape={shape}>
          <LineLayer id={'line-' + id} style={{
            lineColor: id === 'extension' ? '#7c3aed' : id === 'route'
              ? geometry.lines.length === 1 && previewStationId ? '#2563eb' : colors.tint
              : id === 'reachable' ? '#16803c' : '#dc2626',
            lineWidth: id === 'route' ? 4 : 5,
          }} />
        </ShapeSource>
      ))}
      {markers.map(marker => <RouteMarker key={marker.id} marker={marker} selected={marker.id === selectedStationId}
        onSelect={onSelect} />)}
      {location && <MarkerView coordinate={location} allowOverlap>
        <View style={styles.gps} pointerEvents="none" />
      </MarkerView>}
    </VietMapSurface>
  </View>;
}

const RouteMarker = memo(function RouteMarker({ marker, selected, onSelect }: {
  marker: Geometry['markers'][number];
  selected: boolean;
  onSelect?: (id: string) => void;
}) {
  const colors = Colors[useColorScheme()];
  const { id, label, symbol, coordinate } = marker;
  const backgroundColor = marker.warning || id === 'end' ? colors.danger : id === 'limit' ? colors.warning
    : selected ? colors.text : marker.station && !marker.numbered ? colors.surface : colors.tint;
  const foreground = selected && !marker.warning ? colors.surface : backgroundColor === colors.surface ? colors.tint : colors.onTint;
  const borderColor = selected ? colors.warning : marker.estimate === 'far' ? colors.warning
    : marker.estimate === 'unknown' ? colors.icon : marker.station ? colors.tint : colors.onTint;
  const [failedLogo, setFailedLogo] = useState<string>();
  const [loadedLogo, setLoadedLogo] = useState<string>();
  const logoUrl = operatorMarkerLogoUrl(marker.logo);
  const showLogo = !!logoUrl && logoUrl !== failedLogo && !marker.warning;
  const annotation = useAnnotationBitmap([symbol, backgroundColor, borderColor, colors.onTint, marker.logo, showLogo, loadedLogo].join('|'));
  return <PointAnnotation ref={annotation} id={'trip-' + id} coordinate={coordinate} onSelected={marker.station ? () => onSelect?.(id) : undefined}>
    <View collapsable={false} accessibilityLabel={label} style={[styles.pin, selected && styles.selected, { backgroundColor: showLogo ? '#fff' : backgroundColor, borderColor }]}>
      {showLogo ? <>
        <Image key={logoUrl} source={{ uri: logoUrl!, cache: 'force-cache' }} resizeMode="contain" fadeDuration={0} style={styles.logo}
          onLoad={() => setLoadedLogo(logoUrl)} onError={() => setFailedLogo(logoUrl)} />
        <View style={styles.bolt}><Ionicons name="flash" size={10} color="#dc2626" /></View>
      </> : <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: foreground, fontWeight: '700' }}>{symbol}</Text>}
    </View>
  </PointAnnotation>;
}, (prev, next) => {
  const a = prev.marker, b = next.marker;
  return prev.selected === next.selected && prev.onSelect === next.onSelect &&
    a.id === b.id && a.logo === b.logo && a.symbol === b.symbol && a.label === b.label && a.station === b.station &&
    a.warning === b.warning && a.numbered === b.numbered && a.estimate === b.estimate &&
    a.coordinate[0] === b.coordinate[0] && a.coordinate[1] === b.coordinate[1];
});

const styles = StyleSheet.create({
  logo: { width: 24, height: 20 },
  bolt: { position: 'absolute', right: -4, top: -5, color: '#dc2626', fontSize: 10, backgroundColor: 'white' },
  gps: { width: 18, height: 18, borderRadius: 9, borderWidth: 3, borderColor: 'white', backgroundColor: '#2563eb' },
  pin: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  selected: { borderWidth: 4 },
});
