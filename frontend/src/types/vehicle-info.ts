export interface VehicleTechnicalSpecifications {
  consumption_kwh_per_km?: number | null;
  ac_max_power_kw?: number | null;
  dc_max_power_kw?: number | null;
}

export interface VehicleConnectorType {
  id: string;
  code: string;
  name: string;
  current_type: "AC" | "DC";
  is_active: boolean | null;
}

export interface VehicleInfoRequest extends VehicleTechnicalSpecifications {
  connector_type_ids?: string[];
  brand_id: string;
  model: string;
  battery_kwh: number;
  range_nedc_km: number;
}

export interface VehicleInfo extends Omit<
  VehicleInfoRequest,
  "connector_type_ids"
> {
  connector_types?: VehicleConnectorType[];
  id: string;
  created_by_user_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}
