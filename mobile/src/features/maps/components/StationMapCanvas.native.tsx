import { memo, useEffect, useMemo, useRef, useState } from 'react';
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

export default memo(function StationMapCanvas({ stations, selectedId, location, initialRegion, cameraTarget, onRegionComplete, onSelect }: StationMapCanvasProps) {
  const map = useRef<MapView>(null);
  const [ready, setReady] = useState(false);
  const colors = Colors[useColorScheme()];
  const points = useMemo(() => stations.filter(hasStationCoordinates), [stations]);

  useEffect(() => {
    if (!ready || !map.current) return;
    if (initialRegion) return;
    if (location) {
      map.current.animateToRegion(closeRegion({ longitude: location[0], latitude: location[1] }));
      return;
    }
    const coordinates = points.map(({ lat, lng }) => ({ latitude: lat, longitude: lng }));
    const first = coordinates[0];
    if (!first) return;
    if (coordinates.every((point) => point.latitude === first.latitude && point.longitude === first.longitude)) {
      map.current.animateToRegion(closeRegion(first));
    } else {
      map.current.fitToCoordinates(coordinates, { edgePadding, animated: true });
    }
  }, [initialRegion, location, ready, points]);

  useEffect(() => {
    if (ready && initialRegion && cameraTarget) map.current?.animateToRegion(cameraTarget);
  }, [initialRegion, ready, cameraTarget]);

  return (
    <MapView ref={map} style={initialRegion ? StyleSheet.absoluteFill : styles.map} initialRegion={initialRegion ?? vietnam}
      onRegionChangeComplete={onRegionComplete} onMapReady={() => setReady(true)}
      moveOnMarkerPress={false} toolbarEnabled={false}>
      {points.map(({ id, name, lat, lng, status }) => (
        <StationMarker key={id} id={id} name={name} latitude={lat} longitude={lng} selected={id === selectedId}
          maintenance={status === 'maintenance'} custom={!!initialRegion} onSelect={onSelect} />
      ))}
      {location && <Marker coordinate={{ longitude: location[0], latitude: location[1] }}
        title="Vị trí của tôi" pinColor={colors.tint} />}
    </MapView>
  );
});

const StationMarker = memo(function StationMarker({ id, name, latitude, longitude, selected, maintenance, custom,
  onSelect }: LatLng & { id: string; name: string; selected: boolean; maintenance: boolean; custom: boolean;
    onSelect: StationMapCanvasProps['onSelect'] }) {
  const colors = Colors[useColorScheme()];
  const coordinate = useMemo(() => ({ latitude, longitude }), [latitude, longitude]);
  const accent = maintenance ? colors.warning : colors.tint;
  return <Marker coordinate={coordinate} title={name} pinColor={selected ? colors.tint : colors.danger}
    onPress={() => onSelect(id)}>
    {custom && <View style={[styles.marker, { backgroundColor: selected ? colors.tint : colors.surface, borderColor: accent }]}>
      <Ionicons name={maintenance ? 'construct-outline' : 'flash-outline'} size={16} color={selected ? colors.onTint : accent} />
    </View>}
  </Marker>;
});

const styles = StyleSheet.create({ map: { width: '100%', height: 380 }, marker: { width: 29, height: 29, borderRadius: radius.pill, borderWidth: 2, alignItems: 'center', justifyContent: 'center' } });
