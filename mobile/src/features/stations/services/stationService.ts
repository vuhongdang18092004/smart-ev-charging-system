import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiPage, ApiSuccess } from '@/src/types/api';
import { stationSearchParams, type StationCriteria } from '../schemas/stationSearch';
import type { Station, StationDetail } from '../types/stations';

const stationsPath = '/stations';

export const stationService = {
  async list(signal: AbortSignal, filters: { page?: number; size?: number; sort?: string; keyword?: string; status?: 'open'; locationType?: 'public'; parkingFeeType?: 'free' } = {}, criteria?: StationCriteria) {
    const { data } = await axiosClient.get<ApiSuccess<ApiPage<Station>>>(stationsPath, {
      signal,
      params: { page: 0, size: 10, sort: 'name,asc', ...stationSearchParams(criteria), ...filters },
    });
    return data.data;
  },
  async detail(id: string, signal: AbortSignal) {
    const { data } = await axiosClient.get<ApiSuccess<StationDetail>>(`${stationsPath}/${id}`, { signal });
    return data.data;
  },
};
