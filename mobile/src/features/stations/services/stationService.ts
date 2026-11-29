import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiPage, ApiSuccess } from '@/src/types/api';
import type { Station, StationDetail } from '../types/stations';

const stationsPath = '/stations';

export const stationService = {
  async list(signal: AbortSignal, filters: { page?: number; size?: number; keyword?: string; status?: 'open'; locationType?: 'public'; parkingFeeType?: 'free' } = {}) {
    const { data } = await axiosClient.get<ApiSuccess<ApiPage<Station>>>(stationsPath, {
      signal,
      params: { page: 0, size: 10, sort: 'name,asc', ...filters },
    });
    return data.data;
  },
  async detail(id: string, signal: AbortSignal) {
    const { data } = await axiosClient.get<ApiSuccess<StationDetail>>(`${stationsPath}/${id}`, { signal });
    return data.data;
  },
};
