import { useEffect, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { TripRouteMapProps } from './TripRouteMap';

const padding = { top: 28, bottom: 28, left: 28, right: 28 };

export function TripRouteMap({ points, reachable, beyondReserve, endLabel = 'Điểm đến', compact }: TripRouteMapProps) {
  const colors = Colors[useColorScheme()];
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const start = points[0];
  const end = points.at(-1);
  useEffect(() => {
    if (ready && points.length >= 2) map.current?.fitToCoordinates(points, { edgePadding: padding, animated: false });
  }, [points, ready]);
  if (!start || !end || points.length < 2) return null;

  return <MapView ref={map} style={[styles.map, compact && styles.compact]} onMapReady={() => setReady(true)} toolbarEnabled={false}
    initialRegion={{ ...start, latitudeDelta: 0.05, longitudeDelta: 0.05 }}>
    {reachable === undefined && <Polyline coordinates={points} strokeColor={colors.tint} strokeWidth={4} />}
    {reachable && reachable.length > 1 && <Polyline coordinates={reachable} strokeColor="#16803c" strokeWidth={5} />}
    {beyondReserve && beyondReserve.length > 1 && <Polyline coordinates={beyondReserve} strokeColor="#dc2626" strokeWidth={5} />}
    <Marker coordinate={start} title="Điểm bắt đầu" pinColor={colors.tint} />
    <Marker coordinate={end} title={endLabel} pinColor={colors.danger} />
  </MapView>;
}

const styles = StyleSheet.create({
  map: { width: '100%', height: 220 },
  compact: { height: 148 },
});
