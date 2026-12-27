import { z } from 'zod';

const number = z.number().finite().nullish().catch(null);
const text = z.string().nullish().catch(null);
const location = z.object({ address: text, latitude: number, longitude: number }).partial();
const point = z.object({ latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180) });
const stop = z.object({
  sequence: z.number().int().positive(), station_id: z.string(), station_name: text, address: text,
  latitude: number, longitude: number, connector_id: text, connector_code: text, connector_name: text,
  current_type: text, power_kw: number, charging_minutes: number, arrival_soc: number, departure_soc: number,
  energy_kwh: number, price_per_kwh: number, cost_vnd: number, distance_from_prev_km: number, drive_time_from_prev_min: number,
});
export const savedTripDetailSchema = z.object({
  id: z.string(), created_at: z.string(), origin: location, destination: location,
  plan: z.object({
    id: z.string(), saved_at: text, distance_km: number, driving_minutes: number, charging_minutes: number,
    total_minutes: number, energy_kwh: number, cost_vnd: number,
    geometry: z.array(point).catch([]).default([]),
    stops: z.array(z.unknown()).catch([]).default([]).transform(items =>
      items.flatMap(item => {
        const parsed = stop.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      }).sort((a, b) => a.sequence - b.sequence)),
  }).nullish(),
});
export type SavedTripDetail = z.infer<typeof savedTripDetailSchema>;
