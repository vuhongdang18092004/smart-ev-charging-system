import type { TripDraft } from '../schemas/tripDraftSchema';

export type Coordinates = { latitude: number; longitude: number };

export interface SuggestionInput {
  user_vehicle_id: string;
  origin: Coordinates & { address: string };
  destination: (Coordinates & { address: string }) | null;
  initial_soc: number;
  target_soc: number;
  reserve_soc: number;
  search_radius_km: TripDraft['searchRadiusKm'];
}

export interface TripStop {
  station_id: string;
  connector_id: string;
}

export type TripProgressStop = { station_id: string; connector_id?: string };
export type TripProgressInput = Omit<TripPlanInput, 'stops' | 'source'> & { source: 'manual'; stops: TripProgressStop[] };

export interface SuggestionStation {
  operator_logo_url?: string | null;
  price_per_kwh?: number | null;
  operator_name?: string;
  operational_status?: string;
  compatible_connector_count?: number;
  available_compatible_connector_count?: number;
  effective_charging_power_kw?: number | null;
  distance_along_route_km?: number | null;
  distance_to_route_km?: number | null;
  detour_km?: number | null;
  wsm_score?: number | null;
  estimation_quality?: string;
  latitude?: number;
  longitude?: number;
  station_id: string;
  station_name: string;
  address: string;
  compatible_connectors: { id: string; name: string; code: string | null; status?: string; current_type?: string; connector_power_kw?: number | null }[];
  recommended_connector: { id: string } | null;
  distance_from_origin_km: number | null;
  geographic_distance_from_destination_km?: number | null;
  total_distance_km: number | null;
  drive_time_min: number | null;
  energy_needed_kwh: number | null;
  soc_on_arrival: number | null;
  soc_on_departure: number | null;
  soc_at_destination: number | null;
  charge_time_min: number | null;
  estimated_cost_vnd: number | null;
  rank: number | null;
}

export interface TripSuggestion {
  suggestion_id: string;
  result: {
    mode: 'NEARBY' | 'NO_CHARGE_REQUIRED' | 'SINGLE_STOP_POSSIBLE' | 'MULTI_STOP_REQUIRED'
      | 'NO_FEASIBLE_SINGLE_STOP' | 'INSUFFICIENT_INITIAL_RANGE';
    trip_summary: {
      initial_range_km: number;
      direct_distance_km: number | null;
      direct_drive_time_min?: number | null;
      minimum_charging_stops?: number;
      soc_at_destination?: number | null;
      remaining_range_km?: number | null;
      initial_soc?: number;
      reserve_soc?: number;
    };
    polyline: Coordinates[];
    battery_reserve_point?: (Coordinates & { segment_index: number }) | null;
    stations: SuggestionStation[];
    corridor_stations: SuggestionStation[];
  };
}

export interface TripPlanInput {
  suggestion_id: string;
  source: 'suggested' | 'manual';
  stops: TripStop[];
}

export interface TripPlanPreview {
  plan_id: string;
  source: TripPlanInput['source'];
  polyline: Coordinates[];
  distance_km: number;
  driving_minutes?: number;
  charging_minutes?: number;
  estimated_minutes: number;
  cost_vnd: number;
  destination_soc: number;
  stops: (TripStop & {
    station_name: string; arrival_soc: number; departure_soc: number;
    distance_km?: number; driving_minutes?: number; energy_kwh?: number;
    power_kw?: number; charging_minutes?: number; cost_vnd?: number;
  })[];
}

export interface TripPlanProgress {
  last_leg?: {
    distance_km: number; driving_minutes: number; excess_km: number;
    arrival_soc?: number | null; reserve_soc: number; total_distance_km: number;
  };
  reachable: Coordinates[];
  beyond_reserve: Coordinates[];
  remaining_range_km: number;
  blocked_station: string | null;
  stops: TripPlanPreview['stops'];
  preview: TripPlanPreview | null;
}
