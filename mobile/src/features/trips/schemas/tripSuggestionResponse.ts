import { z } from 'zod';
import { coordinatesSchema } from './tripDraftSchema';

export const SUGGESTION_MODES = [
  'NEARBY', 'NO_CHARGE_REQUIRED', 'SINGLE_STOP_POSSIBLE', 'MULTI_STOP_REQUIRED',
  'NO_FEASIBLE_SINGLE_STOP', 'INSUFFICIENT_INITIAL_RANGE',
] as const;

const connector = z.looseObject({ id: z.uuid() });
const station = z.looseObject({
  ...coordinatesSchema.partial().shape,
  station_id: z.uuid(),
  station_name: z.string(),
  address: z.string(),
  compatible_connectors: z.array(connector.extend({
    name: z.string(), code: z.string().nullable(), connector_power_kw: z.number().nullable().optional(),
  })),
  recommended_connector: connector.nullable(),
  distance_from_origin_km: z.number().nullable(),
  geographic_distance_from_destination_km: z.number().nullable().optional(),
  total_distance_km: z.number().nullable(),
  drive_time_min: z.number().nullable(),
  energy_needed_kwh: z.number().nullable(),
  soc_on_arrival: z.number().nullable(),
  soc_on_departure: z.number().nullable(),
  soc_at_destination: z.number().nullable(),
  charge_time_min: z.number().nullable(),
  estimated_cost_vnd: z.number().nullable(),
  rank: z.number().nullable(),
});

export const tripSuggestionResponseSchema = z.object({
  success: z.literal(true),
  data: z.looseObject({
    suggestion_id: z.uuid(),
    result: z.looseObject({
      mode: z.enum(SUGGESTION_MODES),
      trip_summary: z.looseObject({
        initial_range_km: z.number(),
        direct_distance_km: z.number().nullable(),
      }),
      polyline: z.array(coordinatesSchema.loose()),
      battery_reserve_point: coordinatesSchema.extend({ segment_index: z.number().int().nonnegative() }).nullable().optional(),
      stations: z.array(station),
      corridor_stations: z.array(station),
    }),
  }),
});
