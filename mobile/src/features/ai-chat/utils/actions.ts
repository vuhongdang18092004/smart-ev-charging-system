import { z } from 'zod';
import type { Href } from 'expo-router';
import { stationCriteria } from '@/src/features/stations/schemas/stationSearch';

const label = z.string().trim().min(1).max(100);
const noPayload = z.object({}).strict();
const station = z.object({ station_id: z.uuid() }).strict();
const search = z.object({ filters: stationCriteria, location_name: z.string().max(255).nullish(), current_location: z.boolean() })
  .strict().refine(({ filters, current_location }) => {
    const { latitude, longitude, radius_km } = filters;
    if ((latitude == null) !== (longitude == null)) return false;
    return current_location ? latitude == null && radius_km != null : (latitude == null) === (radius_km == null);
  });

export const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('OPEN_STATION_DETAIL'), label, payload: station }),
  z.object({ type: z.literal('OPEN_NAVIGATION'), label, payload: station }),
  z.object({ type: z.literal('OPEN_MAP'), label, payload: z.union([search, noPayload]) }),
  z.object({ type: z.literal('OPEN_FAVORITES'), label, payload: noPayload }),
  z.object({ type: z.literal('OPEN_MY_VEHICLES'), label, payload: noPayload }),
  z.object({ type: z.literal('OPEN_SAVED_TRIPS'), label, payload: noPayload }),
  z.object({ type: z.literal('OPEN_STATION_SEARCH'), label, payload: search }),
]);
export type AIAction = z.infer<typeof actionSchema>;
export function actionRoute(action: AIAction, preset?: string): Href | undefined {
  switch (action.type) {
    case 'OPEN_STATION_DETAIL': return { pathname: '/stations/[id]', params: { id: action.payload.station_id } };
    case 'OPEN_STATION_SEARCH': return preset ? { pathname: '/stations', params: { preset } } : undefined;
    case 'OPEN_MAP': return preset ? { pathname: '/station-map', params: { preset } } : '/station-map';
    case 'OPEN_FAVORITES': return '/favorites';
    case 'OPEN_MY_VEHICLES': return '/vehicles';
    case 'OPEN_SAVED_TRIPS': return '/saved-trips';
    default: return undefined;
  }
}
