import { z } from 'zod';
import { DEFAULT_SEARCH_RADIUS_KM, SEARCH_RADII_KM } from '../constants/tripCopy';

export const coordinatesSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const pointSchema = z.object({ input: z.string().max(200), coordinates: coordinatesSchema.nullable() });
const batteryPercent = z.number().int().min(0).max(100);

export const tripDraftSchema = z.object({
  vehicleId: z.uuid().nullable(),
  origin: pointSchema,
  destination: pointSchema.nullable(),
  initialSoc: batteryPercent,
  targetSoc: batteryPercent,
  reserveSoc: z.number().int().min(0).max(50),
  searchRadiusKm: z.literal(SEARCH_RADII_KM).default(DEFAULT_SEARCH_RADIUS_KM),
});

export type TripDraft = z.infer<typeof tripDraftSchema>;
export type TripPoint = TripDraft['origin'];

export const emptyTripPoint: TripPoint = { input: '', coordinates: null };
export const initialTripDraft: TripDraft = {
  vehicleId: null,
  origin: emptyTripPoint,
  destination: null,
  initialSoc: 100,
  targetSoc: 85,
  reserveSoc: 10,
  searchRadiusKm: DEFAULT_SEARCH_RADIUS_KM,
};
