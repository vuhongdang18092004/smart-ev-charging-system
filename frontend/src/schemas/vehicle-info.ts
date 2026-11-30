import { z } from "zod";
import {
  VEHICLE_INFO_COPY,
  VEHICLE_CONSUMPTION_FIELD,
  VEHICLE_CONSUMPTION_MODE,
  VEHICLE_CONSUMPTION_MODE_FIELD,
  VEHICLE_POWER_FIELDS,
} from "@/constants/vehicle-info";

function technicalSpec(field: { step: string; max: number }) {
  const decimals = field.step.split(".")[1].length;
  const pattern = new RegExp(`^[0-9]+(?:[.][0-9]{1,${decimals}})?$`);
  return z.preprocess(
    (value) => (value === "" || value === undefined ? null : value),
    z
      .string()
      .regex(pattern, VEHICLE_INFO_COPY.invalidSpec)
      .transform(Number)
      .pipe(z.number().positive().max(field.max))
      .nullable(),
  );
}

export function vehicleInfoFormValues(form: FormData) {
  const mode = form.get(VEHICLE_CONSUMPTION_MODE_FIELD);
  return {
    ...Object.fromEntries(form),
    consumption_kwh_per_km: mode === VEHICLE_CONSUMPTION_MODE.manual
      ? form.get(VEHICLE_CONSUMPTION_FIELD.name)
      : undefined,
    connector_type_ids: form.has("connector_types_loaded")
      ? form.getAll("connector_type_ids")
      : undefined,
  };
}

export const vehicleInfoSchema = z.object({
  [VEHICLE_CONSUMPTION_MODE_FIELD]: z.enum(VEHICLE_CONSUMPTION_MODE),
  consumption_kwh_per_km: technicalSpec(VEHICLE_CONSUMPTION_FIELD),
  ac_max_power_kw: technicalSpec(VEHICLE_POWER_FIELDS[0]),
  dc_max_power_kw: technicalSpec(VEHICLE_POWER_FIELDS[1]),
  connector_type_ids: z.array(z.uuid()).optional(),
  brand_id: z.uuid(),
  model: z.string().trim().min(1).max(100),
  battery_kwh: z.coerce.number().positive().max(999999.99),
  range_nedc_km: z.coerce.number().int().min(0).max(2147483647),
}).refine((values) =>
  values.consumption_mode !== VEHICLE_CONSUMPTION_MODE.manual || values.consumption_kwh_per_km !== null,
  { path: [VEHICLE_CONSUMPTION_FIELD.name], message: VEHICLE_INFO_COPY.consumptionRequired },
).transform(({ consumption_mode, ...request }) => ({
  ...request,
  consumption_kwh_per_km: consumption_mode === VEHICLE_CONSUMPTION_MODE.manual ? request.consumption_kwh_per_km : null,
}));
