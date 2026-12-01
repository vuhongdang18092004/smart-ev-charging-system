import type { StationCriteria } from '@/src/features/stations/schemas/stationSearch';
import { create } from 'zustand';

export interface StationFilters { openOnly: boolean; publicOnly: boolean; freeParking: boolean }
export const defaultStationFilters: StationFilters = { openOnly: false, publicOnly: false, freeParking: false };

export type SearchPreset = { id: string; owner: string; label?: string | null; criteria: StationCriteria };

interface StationFilterState {
  filters: StationFilters;
  preset?: SearchPreset;
  applyPreset: (preset?: SearchPreset) => void;
  setFilters: (filters: StationFilters) => void;
}

export const useStationFilterStore = create<StationFilterState>((set) => ({
  filters: defaultStationFilters,
  applyPreset: (preset) => set({ preset }),
  setFilters: (filters) => set({ filters }),
}));
