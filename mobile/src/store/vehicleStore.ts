import { create } from 'zustand';

interface VehicleState {
  selection?: { driverId: string; vehicleId: string };
  select: (driverId: string, vehicleId: string) => void;
}

export const useVehicleStore = create<VehicleState>((set) => ({
  select: (driverId, vehicleId) => set({ selection: { driverId, vehicleId } }),
}));
