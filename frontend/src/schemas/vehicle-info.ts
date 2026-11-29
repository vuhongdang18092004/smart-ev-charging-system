import { z } from "zod";
import {
  VEHICLE_INFO_COPY,
  VEHICLE_SPEC_FIELDS,
} from "@/constants/vehicle-info";

function technicalSpec(field: (typeof VEHICLE_SPEC_FIELDS)[number]) {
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
  return {
    ...Object.fromEntries(form),
    connector_type_ids: form.has("connector_types_loaded")
      ? form.getAll("connector_type_ids")
      : undefined,
  };
}

export const vehicleInfoSchema = z.object({
  consumption_kwh_per_km: technicalSpec(VEHICLE_SPEC_FIELDS[0]),
  ac_max_power_kw: technicalSpec(VEHICLE_SPEC_FIELDS[1]),
  dc_max_power_kw: technicalSpec(VEHICLE_SPEC_FIELDS[2]),
  connector_type_ids: z.array(z.uuid()).optional(),
  brand_id: z.uuid(),
  model: z.string().trim().min(1).max(100),
  battery_kwh: z.coerce.number().positive().max(999999.99),
  range_nedc_km: z.coerce.number().int().min(0).max(2147483647),
});
