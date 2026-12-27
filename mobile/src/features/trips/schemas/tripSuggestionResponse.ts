import { z } from 'zod';
import { coordinatesSchema } from './tripDraftSchema';

export const SUGGESTION_MODES = [
  'NEARBY', 'NO_CHARGE_REQUIRED', 'SINGLE_STOP_POSSIBLE', 'MULTI_STOP_REQUIRED',
  'NO_FEASIBLE_SINGLE_STOP', 'INSUFFICIENT_INITIAL_RANGE',
] as const;

const connector = z.looseObject({ id: z.uuid() });
const station = z.looseObject({
  ...coordinatesSchema.partial().shape,
  price_per_kwh: z.number().nullable().optional(),
  operator_name: z.string().optional(),
  operator_logo_url: z.string().nullable().optional(),
  operational_status: z.string().optional(),
  compatible_connector_count: z.number().int().optional(),
  available_compatible_connector_count: z.number().int().optional(),
  effective_charging_power_kw: z.number().nullable().optional(),
  distance_along_route_km: z.number().nullable().optional(),
  distance_to_route_km: z.number().nullable().optional(),
  detour_km: z.number().nullable().optional(),
  wsm_score: z.number().nullable().optional(),
  estimation_quality: z.string().optional(),
  station_id: z.uuid(),
  station_name: z.string(),
  address: z.string(),
  compatible_connectors: z.array(connector.extend({
    status: z.string().optional(), current_type: z.string().optional(),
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
        direct_drive_time_min: z.number().nullable().optional(),
        minimum_charging_stops: z.number().int().optional(),
        soc_at_destination: z.number().nullable().optional(),
        remaining_range_km: z.number().nullable().optional(),
        initial_soc: z.number().optional(),
        reserve_soc: z.number().optional(),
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
