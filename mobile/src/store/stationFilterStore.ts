import { create } from 'zustand';

export interface StationFilters { openOnly: boolean; publicOnly: boolean; freeParking: boolean }
export const defaultStationFilters: StationFilters = { openOnly: false, publicOnly: false, freeParking: false };

interface StationFilterState {
  filters: StationFilters;
  setFilters: (filters: StationFilters) => void;
}

export const useStationFilterStore = create<StationFilterState>((set) => ({
  filters: defaultStationFilters,
  setFilters: (filters) => set({ filters }),
}));
