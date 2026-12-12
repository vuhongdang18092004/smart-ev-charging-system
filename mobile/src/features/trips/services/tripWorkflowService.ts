import { axiosClient } from '@/src/lib/api/axiosClient';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import type { ApiSuccess } from '@/src/types/api';
import { TRIP_COPY } from '../constants/tripCopy';
import { tripSuggestionResponseSchema } from '../schemas/tripSuggestionResponse';
import type { TripPlanInput, TripPlanPreview, TripPlanProgress, TripProgressInput, TripSuggestion, SuggestionInput } from '../types/tripWorkflow';

const calculationTimeoutMs = 60000;
const log = createDevLogger('TripSuggestion');
const suggestionEndpoint = '/v1/suggestions/stations';

export class SuggestionResponseError extends Error {}

export const tripWorkflowService = {
  async suggest(input: SuggestionInput): Promise<TripSuggestion> {
    log.debug('sending suggestion', { endpoint: suggestionEndpoint });
    const { data, status } = await axiosClient.post<unknown>(suggestionEndpoint, input,
      { timeout: calculationTimeoutMs, headers: { 'Accept-Language': 'vi' } });
    log.debug('received suggestion response', { status });
    const response = tripSuggestionResponseSchema.safeParse(data);
    if (!response.success) {
      log.error('invalid suggestion response', { kind: 'response-validation', status });
      throw new SuggestionResponseError(TRIP_COPY.calculationFailed);
    }
    const { result } = response.data.data;
    const details = { mode: result.mode, stationCount: result.stations.length, corridorCount: result.corridor_stations.length };
    log.debug('parsed and validated suggestion response', { status, mode: result.mode });
    log.info(result.stations.length ? 'suggestion results' : 'valid response without ranked stations', details);
    return response.data.data;
  },
  async preview(input: TripPlanInput) {
    const { data } = await axiosClient.post<ApiSuccess<TripPlanPreview>>('/v1/trips/preview', input, { timeout: calculationTimeoutMs });
    return data.data;
  },
  async save(planId: string) {
    const { data } = await axiosClient.post<ApiSuccess<{ trip_id: string; route_plan_id: string }>>('/v1/trips', { plan_id: planId });
    return data.data;
  },
  async progress(input: TripProgressInput) {
    const { data } = await axiosClient.post<ApiSuccess<TripPlanProgress>>('/v1/trips/progress', input, { timeout: calculationTimeoutMs });
    return data.data;
  },
};
