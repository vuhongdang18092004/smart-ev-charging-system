import Ionicons from '@expo/vector-icons/Ionicons';
import { Camera, Map, Marker, type CameraRef } from '@maplibre/maplibre-react-native';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing } from '@/src/constants/theme';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';
import type { MapPoint, StationMapCanvasProps } from './StationMapCanvas';

const vietnam: MapPoint = [106, 16];

export default function StationMapCanvas({ stations, selectedId, location, styleUrl, onSelect, onFail }: StationMapCanvasProps) {
  const camera = useRef<CameraRef>(null);
  const colors = Colors[useColorScheme()];
  const located = stations.filter(hasStationCoordinates);
  const selected = located.find((station) => station.id === selectedId);
  const first = located[0];

  useEffect(() => {
    if (location) camera.current?.flyTo({ center: location, zoom: 14, duration: 350 });
  }, [location]);

  return (
    <Map mapStyle={styleUrl} style={styles.map} onDidFailLoadingMap={onFail}>
      <Camera ref={camera} initialViewState={{ center: first ? [first.lng, first.lat] : vietnam, zoom: first ? 12 : 5 }} />
      {located.map((station) => (
        <Marker key={station.id} id={station.id} lngLat={[station.lng, station.lat]} onPress={() => onSelect(station.id)}>
          <View style={[styles.marker, { backgroundColor: selected?.id === station.id ? colors.tint : colors.surface }]}>
            <Ionicons name="flash" size={sizing.icon} color={selected?.id === station.id ? colors.onTint : colors.tint} />
          </View>
        </Marker>
      ))}
      {location && <Marker id="driver-position" lngLat={location}>
        <View style={[styles.marker, { backgroundColor: colors.subtle }]}>
          <Ionicons name="locate" size={sizing.icon} color={colors.tint} />
        </View>
      </Marker>}
    </Map>
  );
}

const styles = StyleSheet.create({
  map: { width: '100%', height: 360 },
  marker: { width: sizing.touch, height: sizing.touch, borderRadius: radius.pill,
    alignItems: 'center', justifyContent: 'center' },
});
