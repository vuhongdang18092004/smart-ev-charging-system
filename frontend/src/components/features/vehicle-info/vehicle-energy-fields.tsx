"use client";

import { useState } from "react";
import { BaseButton } from "@/components/base/base-button";
import { BaseInput } from "@/components/base/base-input";
import { BaseSelect } from "@/components/base/base-select";
import {
  VEHICLE_CONSUMPTION_FIELD as consumption,
  VEHICLE_CONSUMPTION_MODE as mode,
  VEHICLE_CONSUMPTION_MODE_FIELD,
  VEHICLE_INFO_COPY as text,
} from "@/constants/vehicle-info";
import type { VehicleInfo } from "@/types/vehicle-info";
import { calculateVehicleConsumptionEstimate, formatVehicleConsumptionEstimate } from "@/utils/vehicle-consumption";

export function VehicleEnergyFields({ vehicle }: { vehicle?: VehicleInfo }) {
  const [battery, setBattery] = useState(vehicle?.battery_kwh.toString() ?? "");
  const [range, setRange] = useState(vehicle?.range_nedc_km.toString() ?? "");
  const [customValue, setCustomValue] = useState(vehicle?.consumption_kwh_per_km?.toString() ?? "");
  const [manual, setManual] = useState(vehicle?.consumption_kwh_per_km != null);
  const estimate = formatVehicleConsumptionEstimate(Number(battery), Number(range));
  const estimateNumber = calculateVehicleConsumptionEstimate(Number(battery), Number(range));
  const rounded = estimateNumber?.toFixed(consumption.step.split(".")[1].length);
  const canUseEstimate = rounded !== undefined && Number(rounded) >= Number(consumption.step)
    && Number(rounded) <= consumption.max;

  return (
    <>
      <BaseInput name="battery_kwh" label={text.battery} type="number" step="0.01" min="0.01" required
        value={battery} onChange={(event) => setBattery(event.target.value)} />
      <BaseInput name="range_nedc_km" label={text.range} type="number" min="0" required
        value={range} onChange={(event) => setRange(event.target.value)} />
      <BaseSelect name={VEHICLE_CONSUMPTION_MODE_FIELD} label={text.consumptionMode}
        value={manual ? mode.manual : mode.automatic}
        onChange={(event) => setManual(event.target.value === mode.manual)}
        options={[
          { value: mode.automatic, label: text.consumptionAutomatic },
          { value: mode.manual, label: text.consumptionManual },
        ]} />
      {manual ? (
        <>
          <BaseInput name={consumption.name} label={consumption.label} type="number" step={consumption.step}
            min={consumption.step} max={consumption.max} required value={customValue}
            onChange={(event) => setCustomValue(event.target.value)} />
          <p className="text-sm">{text.consumptionManualHelp}</p>
        </>
      ) : (
        <div className="grid gap-2">
          <output className="text-sm">
            {estimate === null ? text.consumptionUnavailable : text.consumptionEstimate(estimate)}
          </output>
          <p className="text-sm">{text.consumptionAutomaticHelp}</p>
          {canUseEstimate && <BaseButton className="justify-self-start" onClick={() => {
            setCustomValue(rounded);
            setManual(true);
          }}>{text.consumptionSaveEstimate}</BaseButton>}
        </div>
      )}
    </>
  );
}
