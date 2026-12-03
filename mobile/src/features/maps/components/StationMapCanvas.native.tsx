import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';
import { radius } from '@/src/constants/theme';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';
import type { StationMapCanvasProps } from './StationMapCanvas';

const vietnam = { latitude: 16, longitude: 106, latitudeDelta: 18, longitudeDelta: 18 };
const edgePadding = { top: 40, bottom: 40, left: 40, right: 40 };

function closeRegion(point: LatLng) {
  return { ...point, latitudeDelta: 0.035, longitudeDelta: 0.035 };
}

export default function StationMapCanvas({ stations, selectedId, location, initialRegion, cameraTarget, onRegionComplete, onSelect }: StationMapCanvasProps) {
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const colors = Colors[useColorScheme()];

  useEffect(() => {
    if (!ready || !map.current) return;
    if (initialRegion) return;
    if (location) {
      map.current.animateToRegion(closeRegion({ longitude: location[0], latitude: location[1] }));
      return;
    }
    const points = stations.filter(hasStationCoordinates).map(({ lat, lng }) => ({ latitude: lat, longitude: lng }));
    const first = points[0];
    if (!first) return;
    if (points.every((point) => point.latitude === first.latitude && point.longitude === first.longitude)) {
      map.current.animateToRegion(closeRegion(first));
    } else {
      map.current.fitToCoordinates(points, { edgePadding, animated: true });
    }
  }, [initialRegion, location, ready, stations]);

  useEffect(() => {
    if (ready && initialRegion && cameraTarget) map.current?.animateToRegion(cameraTarget);
  }, [initialRegion, ready, cameraTarget]);

  return (
    <MapView ref={map} style={initialRegion ? StyleSheet.absoluteFill : styles.map} initialRegion={initialRegion ?? vietnam}
      onRegionChangeComplete={onRegionComplete} onMapReady={() => setReady(true)}
      moveOnMarkerPress={false} toolbarEnabled={false}>
      {stations.filter(hasStationCoordinates).map((station) => (
        <Marker key={station.id} coordinate={{ latitude: station.lat, longitude: station.lng }}
          // Android's marker setter unboxes the color, so keep it defined when selection changes.
          title={station.name} pinColor={station.id === selectedId ? colors.tint : colors.danger}
          onPress={() => onSelect(station.id)}>
          {initialRegion && <View style={[styles.marker, { backgroundColor: station.id === selectedId ? colors.tint : colors.surface,
            borderColor: station.status === 'maintenance' ? colors.warning : colors.tint }] }>
            <Ionicons name={station.status === 'maintenance' ? 'construct-outline' : 'flash-outline'} size={16}
              color={station.id === selectedId ? colors.onTint : station.status === 'maintenance' ? colors.warning : colors.tint} />
          </View>}
        </Marker>
      ))}
      {location && <Marker coordinate={{ longitude: location[0], latitude: location[1] }}
        title="Vị trí của tôi" pinColor={colors.tint} />}
    </MapView>
  );
}

const styles = StyleSheet.create({ map: { width: '100%', height: 380 }, marker: { width: 29, height: 29, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' } });
