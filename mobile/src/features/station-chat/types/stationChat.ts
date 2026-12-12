export interface StationChatContext {
  station_name?: string | null;
  area?: string | null;
  connector_code?: string | null;
  current_type?: 'AC' | 'DC' | null;
  status?: 'open' | 'closed' | 'temporarily_closed' | 'maintenance' | null;
  always_open?: boolean | null;
  min_power_kw?: number | null;
  max_price_per_kwh?: number | null;
}

export interface StationChatResult {
  message: string;
  context?: StationChatContext | null;
  stations: {
    id: string;
    name: string;
    address: string;
    status: string;
    always_open?: boolean | null;
    opening_time?: string | null;
    closing_time?: string | null;
    price_per_kwh?: number | null;
    max_power_kw?: number | null;
    connector_codes: string[];
  }[];
}
