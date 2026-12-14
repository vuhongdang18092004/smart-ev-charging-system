import { z } from 'zod';
import { coordinatesSchema } from './tripDraftSchema';
import type { TripProgressStop } from '../types/tripWorkflow';

const metric = z.number().nonnegative();
const soc = metric.max(1);
const stop = z.object({
  station_id: z.uuid(), connector_id: z.uuid(), station_name: z.string(),
  arrival_soc: soc, departure_soc: soc, distance_km: metric, driving_minutes: metric,
  energy_kwh: metric, power_kw: metric, charging_minutes: metric, cost_vnd: metric,
});
const stopFields = stop.keyof().options;
const progress = z.object({
  reachable: z.array(coordinatesSchema).min(1),
  beyond_reserve: z.array(coordinatesSchema),
  remaining_range_km: metric,
  blocked_station: z.string().min(1).nullable(),
  stops: z.array(stop).max(5),
  last_leg: z.object({
    distance_km: metric, driving_minutes: metric, excess_km: metric,
    arrival_soc: soc.nullish(), reserve_soc: soc, total_distance_km: metric,
  }).optional(),
  preview: z.object({
    plan_id: z.uuid(), source: z.literal('manual'), polyline: z.array(coordinatesSchema).min(2),
    distance_km: metric, driving_minutes: metric, charging_minutes: metric, estimated_minutes: metric,
    cost_vnd: metric, destination_soc: soc, stops: z.array(stop).min(1).max(5),
  }).nullable(),
});

export function verifiedProgress(raw: unknown, requested: TripProgressStop[]) {
  const parsed = progress.safeParse(raw);
  if (!parsed.success) return;
  const data = parsed.data;
  const { stops, blocked_station, preview, beyond_reserve } = data;
  if (blocked_station ? stops.length >= requested.length : stops.length !== requested.length) return;
  if (!stops.every((s, i) => s.station_id === requested[i].station_id &&
    (!requested[i].connector_id || s.connector_id === requested[i].connector_id))) return;
  if (preview) {
    if (blocked_station || beyond_reserve.length || preview.stops.length !== stops.length ||
      !preview.stops.every((s, i) => stopFields.every(field => s[field] === stops[i][field]))) return;
  } else if (beyond_reserve.length < 2) return;
  return data;
}
