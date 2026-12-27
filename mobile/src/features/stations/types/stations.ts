export interface Station {
  id: string;
  operator_logo_url?: string | null;
  name: string;
  address: string;
  lat: number;
  lng: number;
  status: string;
  is_24_7: boolean;
  opening_time: string | null;
  closing_time: string | null;
  location_type: 'public' | 'private';
  parking_fee_type: 'free' | 'paid' | 'unknown';
  avg_rating: number;
  rating_count: number;
  price_per_kwh: number | null;
  max_power_kw?: number | null;
  phone: string | null;
  images: StationImage[];
}

interface StationImage {
  id: string;
  url: string;
  caption: string | null;
  is_primary: boolean;
  sort_order: number;
}

interface Connector {
  id: string;
  connector_type_id: string;
  connector_type_name?: string | null;
  code: string | null;
  power_kw: number | null;
  status: string;
}

export interface StationDetail {
  station: Station;
  connectors: Connector[];
}
