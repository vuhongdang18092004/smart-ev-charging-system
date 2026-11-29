import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ApiError, authErrorMessage } from '@/src/lib/api/apiError';
import { VEHICLE_COPY as copy } from '../constants';
import { vehicleService } from '../services/vehicleService';

const vehicleKey = ['driver-vehicles'];

export function useDriverVehicles() {
  return useQuery({ queryKey: vehicleKey, queryFn: ({ signal }) => vehicleService.list(signal) });
}

export function useVehicles(detailId?: string) {
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mutating = useRef(false);
  const vehicles = useDriverVehicles();
  const options = useQuery({ queryKey: ['vehicle-options'], queryFn: ({ signal }) => vehicleService.options(signal) });
  const vehicle = useQuery({
    queryKey: [...vehicleKey, detailId],
    queryFn: ({ signal }) => {
      if (!detailId) throw new Error('Thiếu mã phương tiện.');
      return vehicleService.detail(detailId, signal);
    },
    enabled: !!detailId,
  });

  async function submit(action: () => Promise<void>) {
    if (mutating.current) return;
    mutating.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
      await client.invalidateQueries({ queryKey: vehicleKey });
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) setError(copy.notFound);
      else if (cause instanceof ApiError && cause.status === 403) setError(copy.forbidden);
      else if (cause instanceof ApiError) setError(authErrorMessage(cause));
      else setError(copy.saveError);
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  return {
    data: vehicles.data && options.data ? { vehicles: vehicles.data, options: options.data } : undefined,
    loading: vehicles.isPending || options.isPending,
    failed: vehicles.isError || options.isError,
    busy,
    error,
    submit,
    detail: vehicle.isPending ? undefined : { vehicle: vehicle.data, failed: vehicle.isError },
    reload: () => { void vehicles.refetch(); void options.refetch(); },
    save: vehicleService.save,
    remove: vehicleService.remove,
  };
}
