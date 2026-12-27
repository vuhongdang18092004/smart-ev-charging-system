import { z } from 'zod';

const number = z.number().finite().nullish().catch(null);
const text = z.string().nullish().catch(null);
const location = z.object({ address: text, latitude: number, longitude: number }).partial();
const point = z.object({ latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180) });
const stop = z.object({
  sequence: z.number().int().positive(), station_id: text, station_name: text, address: text,
  latitude: number, longitude: number, connector_id: text, connector_code: text, connector_name: text,
  current_type: text, power_kw: number, charging_minutes: number, arrival_soc: number, departure_soc: number,
  energy_kwh: number, price_per_kwh: number, cost_vnd: number, distance_from_prev_km: number, drive_time_from_prev_min: number,
});
const stops = z.array(z.unknown()).nullish().catch(null).transform(items => {
  const parsed = (items ?? []).flatMap(item => {
    const result = stop.safeParse(item);
    return result.success ? [result.data] : [];
  }).sort((a, b) => a.sequence - b.sequence);
  return { items: parsed, complete: Array.isArray(items) && parsed.length === items.length &&
    parsed.every((item, index) => item.sequence === index + 1) };
});
export const savedTripDetailSchema = z.object({
  id: z.string(), created_at: z.string(), origin: location, destination: location,
  plan: z.object({
    id: z.string(), saved_at: text, distance_km: number, driving_minutes: number, charging_minutes: number,
    total_minutes: number, energy_kwh: number, cost_vnd: number,
    geometry: z.array(point).catch([]).default([]),
    stops,
  }).transform(plan => ({ ...plan, stops: plan.stops.items, stopsComplete: plan.stops.complete })).nullish(),
});
export type SavedTripDetail = z.infer<typeof savedTripDetailSchema>;
