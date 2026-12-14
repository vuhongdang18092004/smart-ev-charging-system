import { z } from 'zod';
import { coordinatesSchema } from './tripDraftSchema';

const metric = z.number().nonnegative();
const soc = metric.max(1);
const line = z.array(coordinatesSchema).min(2).refine(points => points.some(p =>
  p.latitude !== points[0].latitude || p.longitude !== points[0].longitude));

export const segmentSchema = z.object({
  suggestion_id: z.uuid(), station_id: z.uuid(),
  mode: z.enum(['NEARBY', 'NO_CHARGE_REQUIRED']),
  segment: z.enum(['ORIGIN_TO_STATION', 'DESTINATION_TO_STATION']),
  polyline: line, distance_km: metric, drive_time_min: metric, energy_feasible: z.boolean(),
  soc_on_arrival: soc.nullish(), total_distance_km: metric, total_drive_time_min: metric,
});

export const directSchema = z.object({
  plan_id: z.uuid(), source: z.literal('suggested'), polyline: line, distance_km: metric,
  driving_minutes: metric, charging_minutes: metric, estimated_minutes: metric,
  cost_vnd: metric, destination_soc: soc, stops: z.tuple([]),
});

// Display data only. A suggested plan ID must never enter the manual save flow.
export const singleSchema = z.object({
  source: z.literal('suggested'), polyline: line, distance_km: metric,
  driving_minutes: metric, charging_minutes: metric, estimated_minutes: metric,
  cost_vnd: metric, destination_soc: soc,
  stops: z.array(z.object({
    station_id: z.uuid(), connector_id: z.uuid(), distance_km: metric, driving_minutes: metric,
    arrival_soc: soc, departure_soc: soc, charging_minutes: metric, cost_vnd: metric,
  })).length(1),
}).refine(p => p.distance_km >= p.stops[0].distance_km && p.driving_minutes >= p.stops[0].driving_minutes);
export type StationPreview = z.infer<typeof singleSchema> | z.infer<typeof segmentSchema>;
