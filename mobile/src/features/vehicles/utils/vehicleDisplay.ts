import type { VehicleOption } from '../types/vehicles';

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
export function vehicleNumber(value?: number | null) {
  return value != null && Number.isFinite(value) ? number.format(value) : undefined;
}

const normalize = (value?: string) => value?.trim().replace(/\s+/g, ' ') ?? '';

export function vehicleDisplay(option?: Partial<VehicleOption>, name?: string) {
  const brand = normalize(option?.brand_name);
  const model = normalize(option?.model);
  // Only suppress a separate brand prefix. Never strip characters from the model or nickname.
  const branded = model.toLowerCase().startsWith(brand.toLowerCase()) &&
    (!model[brand.length] || /[\s-]/.test(model[brand.length]));
  const label = branded ? model : [brand, model].filter(Boolean).join(' ');
  const custom = name?.trim() && ![label, model].includes(normalize(name)) ? name : undefined;
  return { title: custom || label || name?.trim() || 'Xe của tôi', subtitle: custom ? label : '' };
}
