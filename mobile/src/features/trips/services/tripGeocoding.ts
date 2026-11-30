import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { TRIP_COPY } from '../constants/tripCopy';
import { coordinatesSchema, type TripPoint } from '../schemas/tripDraftSchema';

const coordinatePair = /^([+-]?\d+(?:\.\d+)?)\s*[,;]\s*([+-]?\d+(?:\.\d+)?)$/;

export async function resolveTripPoint(rawInput: string): Promise<TripPoint> {
  const input = rawInput.trim();
  const pair = coordinatePair.exec(input);
  if (pair) {
    const result = coordinatesSchema.safeParse({ latitude: Number(pair[1]), longitude: Number(pair[2]) });
    if (!result.success) throw new Error(TRIP_COPY.invalidCoordinates);
    return { input, coordinates: result.data };
  }
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') throw new Error(TRIP_COPY.locationUnsupported);
  if (Platform.OS === 'android' && !(await Location.requestForegroundPermissionsAsync()).granted) {
    throw new Error(TRIP_COPY.locationPermission);
  }
  const matches = await Location.geocodeAsync(input).catch(() => {
    throw new Error(TRIP_COPY.locationFailed);
  });
  const result = coordinatesSchema.safeParse(matches[0]);
  if (!result.success) throw new Error(TRIP_COPY.noPoint);
  return { input, coordinates: result.data };
}
