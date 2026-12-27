import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Camera, type CameraRef, LineLayer, PointAnnotation, ShapeSource } from '@vietmap/vietmap-gl-react-native';
import { VietMapSurface, type MapStatus } from '../../maps/components/VietMapSurface.native';
import type { SavedTripMapProps } from './SavedTripMap';

function coordinate(p: { latitude?: number | null; longitude?: number | null }): [number, number] | undefined {
  const { latitude, longitude } = p;
  return typeof latitude === 'number' && Math.abs(latitude) <= 90 &&
    typeof longitude === 'number' && Math.abs(longitude) <= 180 ? [longitude, latitude] : undefined;
}

export function SavedTripMap({ origin, destination, geometry, stops }: SavedTripMapProps) {
  const [status, setStatus] = useState<MapStatus>('loading');
  const camera = useRef<CameraRef>(null);
  const markers = useMemo(() => [
    { id: 'start', label: 'A', point: coordinate(origin) },
    ...stops.map(s => ({ id: 'stop-' + s.sequence, label: String(s.sequence), point: coordinate(s) })),
    { id: 'end', label: 'B', point: coordinate(destination) },
  ].filter((m): m is { id: string; label: string; point: [number, number] } => !!m.point), [origin, destination, stops]);
  const path = useMemo(() => geometry.map(coordinate), [geometry]);
  const shape = useMemo(() => path.length >= 2 && path.every((p): p is [number, number] => !!p)
    ? { type: 'LineString' as const, coordinates: path } : undefined, [path]);
  const bounds = useMemo(() => {
    const points = [...markers.map(m => m.point), ...(shape?.coordinates ?? [])];
    if (!points.length) return undefined;
    return {
      ne: [Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))],
      sw: [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1]))],
    };
  }, [markers, shape]);
  useEffect(() => {
    if (status !== 'ready' || !bounds || !camera.current) return;
    if (bounds.ne[0] === bounds.sw[0] && bounds.ne[1] === bounds.sw[1]) {
      camera.current.setCamera({ centerCoordinate: bounds.ne, zoomLevel: 13, animationDuration: 0 });
    } else camera.current.fitBounds(bounds.ne, bounds.sw, 32, 0);
  }, [status, bounds]);
  if (!bounds) return null;
  return <View style={styles.map}>
    <VietMapSurface style={StyleSheet.absoluteFill} status={status} setStatus={setStatus}>
      <Camera ref={camera} defaultSettings={{ centerCoordinate: markers[0]?.point ?? bounds.ne, zoomLevel: 12 }} />
      {shape && <ShapeSource id="saved-trip-route" shape={shape}>
        <LineLayer id="saved-trip-line" style={{ lineColor: '#2563eb', lineWidth: 4 }} />
      </ShapeSource>}
      {markers.map(m => <PointAnnotation key={m.id} id={m.id} coordinate={m.point}>
        <View collapsable={false} style={styles.marker}><Text style={styles.label}>{m.label}</Text></View>
      </PointAnnotation>)}
    </VietMapSurface>
  </View>;
}

const styles = StyleSheet.create({
  map: { height: 260, borderRadius: 12, overflow: 'hidden' },
  marker: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#2563eb', alignItems: 'center', justifyContent: 'center' },
  label: { color: '#fff', fontWeight: '700' },
});
