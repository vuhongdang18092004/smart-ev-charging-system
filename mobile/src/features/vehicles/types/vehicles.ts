export interface VehicleConnectorType {
  id: string;
  code: string;
  name: string;
  current_type: 'AC' | 'DC';
  is_active: boolean | null;
}

export interface VehicleOption {
  range_nedc_km?: number | null;
  battery_kwh?: number | null;
  consumption_kwh_per_km?: number | null;
  ac_max_power_kw?: number | null;
  dc_max_power_kw?: number | null;
  connector_types?: VehicleConnectorType[];
  id: string;
  brand_id: string;
  brand_name: string;
  model: string;
}

export interface UserVehicle {
  name: string;
  id: string;
  vehicle_info_id: string;
  vehicle_option?: VehicleOption;
}

export interface VehiclePage<T> {
  content: T[];
  total_pages: number;
}
