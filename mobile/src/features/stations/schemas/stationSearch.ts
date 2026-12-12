import { z } from 'zod';
const ids = z.array(z.uuid()).max(10).nullish();
const amount = z.number().nonnegative().nullish();
const flag = z.boolean().nullish();
export const stationCriteria = z.object({
  keyword: z.string().max(200).nullish(), operator_id: z.uuid().nullish(),
  status: z.enum(['open','closed','temporarily_closed','maintenance']).nullish(),
  location_type: z.enum(['public','private']).nullish(), parking_fee_type: z.enum(['free','paid','unknown']).nullish(),
  area: z.string().max(200).nullish(), operator_ids: ids, brand_ids: ids, connector_type_ids: ids,
  statuses: z.array(z.enum(['open', 'closed', 'temporarily_closed', 'maintenance'])).max(4).nullish(),
  min_power_kw: amount, max_power_kw: amount, min_price_per_kwh: amount, max_price_per_kwh: amount,
  min_price_exclusive: flag, max_price_exclusive: flag, available_connector_only: flag,
  latitude: z.number().min(-90).max(90).nullish(), longitude: z.number().min(-180).max(180).nullish(),
  radius_km: z.number().min(0.1).max(50).nullish(),
  south: z.number().min(-90).max(90).nullish(), north: z.number().min(-90).max(90).nullish(),
  west: z.number().min(-180).max(180).nullish(), east: z.number().min(-180).max(180).nullish(),
  always_open: flag,
  vehicle_categories: z.array(z.enum(['VINFAST', 'OTHER_EV'])).max(2).nullish(),
  power_categories: z.array(z.enum(['AC', 'DC_20_60', 'DC_60_120', 'DC_120_180', 'DC_ABOVE_180'])).max(5).nullish(),
}).strict();
export type StationCriteria = z.infer<typeof stationCriteria>;
export function stationSearchParams(criteria: StationCriteria | undefined) {
  return Object.fromEntries(Object.entries(criteria ?? {}).filter(([, value]) => value != null && (!Array.isArray(value) || value.length))
    .map(([key, value]) => [key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()),
      Array.isArray(value) ? value.join(',') : value]));
}
