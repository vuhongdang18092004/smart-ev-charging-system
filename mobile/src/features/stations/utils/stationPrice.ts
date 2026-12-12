import { formatVnd } from '@/src/lib/formatVnd';

export const formatStationPrice = (value: number) => `${formatVnd(value)}/kWh`;
