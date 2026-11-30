const consumptionFormat = new Intl.NumberFormat("vi-VN", { maximumSignificantDigits: 4 });

export function calculateVehicleConsumptionEstimate(batteryKwh: number, rangeNedcKm: number) {
  if (!Number.isFinite(batteryKwh) || batteryKwh <= 0 || !Number.isInteger(rangeNedcKm) || rangeNedcKm <= 0) {
    return null;
  }
  const estimate = batteryKwh / rangeNedcKm;
  return Number.isFinite(estimate) ? estimate : null;
}

export function formatVehicleConsumptionEstimate(batteryKwh: number, rangeNedcKm: number) {
  const estimate = calculateVehicleConsumptionEstimate(batteryKwh, rangeNedcKm);
  return estimate === null ? null : consumptionFormat.format(estimate);
}
