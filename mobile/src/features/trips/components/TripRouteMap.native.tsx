import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Camera, type CameraRef, LineLayer, PointAnnotation, ShapeSource } from '@vietmap/vietmap-gl-react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { VietMapSurface, type MapStatus, useAnnotationBitmap } from '../../maps/components/VietMapSurface.native';
import { tripMapGeometry } from '../utils/tripMapGeometry';
import type { TripRouteMapProps } from './TripRouteMap';

export const TripRouteMap = memo(function TripRouteMap(props: TripRouteMapProps) {
  const geometry = useMemo(() => tripMapGeometry(props), [props]);
  if (!geometry) return null;
  return <RouteCanvas geometry={geometry} compact={props.compact} />;
});

type Geometry = NonNullable<ReturnType<typeof tripMapGeometry>>;

function RouteCanvas({ geometry, compact }: { geometry: Geometry; compact?: boolean }) {
  const colors = Colors[useColorScheme()];
  const camera = useRef<CameraRef>(null);
  const [status, setStatus] = useState<MapStatus>('loading');
  const [selection, setSelection] = useState<Geometry['markers'][number]>();
  const { west, east, south, north, markers, lines } = geometry;
  const selected = selection && markers.includes(selection) ? selection : undefined;
  const [defaults] = useState(() => ({ centerCoordinate: [(west + east) / 2, (south + north) / 2], zoomLevel: 12 }));

  useEffect(() => {
    if (status !== 'ready') return;
    if (east === west && north === south) {
      camera.current?.setCamera({ centerCoordinate: [west, south], zoomLevel: 15, animationDuration: 0 });
    } else {
      camera.current?.fitBounds([east, north], [west, south], 28, 0);
    }
  }, [status, east, west, north, south, compact]);

  return <View style={[styles.map, compact && styles.compact]}>
    <VietMapSurface style={StyleSheet.absoluteFill} status={status} setStatus={setStatus}>
      <Camera ref={camera} defaultSettings={defaults} />
      {lines.map(({ id, shape }) => (
        <ShapeSource key={id} id={'trip-' + id} shape={shape}>
          <LineLayer id={'line-' + id} style={{
            lineColor: id === 'route' ? colors.tint : id === 'reachable' ? '#16803c' : '#dc2626',
            lineWidth: id === 'route' ? 4 : 5,
          }} />
        </ShapeSource>
      ))}
      {markers.map(marker => <RouteMarker key={marker.id} marker={marker} selected={marker === selected}
        onSelect={setSelection} />)}
    </VietMapSurface>
    {status === 'ready' && selected && <View pointerEvents="none" style={[styles.label, { backgroundColor: colors.surface }]}>
      <Text accessibilityLiveRegion="polite" numberOfLines={1} style={{ color: colors.text }}>{selected.label}</Text>
    </View>}
  </View>;
}

const RouteMarker = memo(function RouteMarker({ marker, selected, onSelect }: {
  marker: Geometry['markers'][number];
  selected: boolean;
  onSelect: (marker: Geometry['markers'][number]) => void;
}) {
  const colors = Colors[useColorScheme()];
  const { id, label, symbol, coordinate } = marker;
  const backgroundColor = id === 'end' ? colors.danger : id === 'limit' ? colors.warning : colors.tint;
  const borderColor = selected ? colors.text : colors.onTint;
  const annotation = useAnnotationBitmap([symbol, backgroundColor, borderColor, colors.onTint].join('|'));
  return <PointAnnotation ref={annotation} id={'trip-' + id} coordinate={coordinate} onSelected={() => onSelect(marker)}>
    <View collapsable={false} accessibilityLabel={label} style={[styles.pin, { backgroundColor, borderColor }]}>
      <Text numberOfLines={1} adjustsFontSizeToFit style={{ color: colors.onTint, fontWeight: '700' }}>{symbol}</Text>
    </View>
  </PointAnnotation>;
});

const styles = StyleSheet.create({
  map: { width: '100%', height: 220 },
  compact: { height: 148 },
  pin: { width: 29, height: 29, borderRadius: 15, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  label: { position: 'absolute', top: 4, alignSelf: 'center', maxWidth: '84%', borderRadius: 8, paddingHorizontal: 8 },
});
