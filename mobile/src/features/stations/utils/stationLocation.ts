import { Alert, Linking } from 'react-native';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import type { Station } from '../types/stations';

export function hasStationCoordinates({ lat, lng }: Pick<Station, 'lat' | 'lng'>) {
  return typeof lat === 'number' && Math.abs(lat) <= 90 && typeof lng === 'number' && Math.abs(lng) <= 180;
}

export function openStationLink(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert(DRIVER_COPY.linkError));
}

export function openStationDirections(station: Pick<Station, 'lat' | 'lng'>) {
  if (hasStationCoordinates(station)) {
    openStationLink(`https://www.google.com/maps/dir/?api=1&destination=${station.lat},${station.lng}`);
  }
}
