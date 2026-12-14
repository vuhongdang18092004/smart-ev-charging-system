import { axiosClient } from '@/src/lib/api/axiosClient';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import type { ApiSuccess } from '@/src/types/api';
import { TRIP_COPY } from '../constants/tripCopy';
import { verifiedProgress } from '../schemas/manualProgress';
import { directSchema, segmentSchema, singleSchema, type StationPreview } from '../schemas/stationPreview';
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
  async stationPreview(suggestion_id: string, mode: TripSuggestion['result']['mode'], station_id: string,
    connectorId?: string): Promise<StationPreview> {
    if (mode === 'SINGLE_STOP_POSSIBLE') {
      if (!connectorId) throw new SuggestionResponseError(TRIP_COPY.planInvalid);
      const plan = singleSchema.safeParse(await tripWorkflowService.preview({
        suggestion_id, source: 'suggested', stops: [{ station_id, connector_id: connectorId }],
      }));
      if (!plan.success || plan.data.stops[0].station_id !== station_id || plan.data.stops[0].connector_id !== connectorId)
        throw new SuggestionResponseError(TRIP_COPY.invalidRoute);
      return plan.data;
    }
    if (mode !== 'NEARBY' && mode !== 'NO_CHARGE_REQUIRED') throw new SuggestionResponseError(TRIP_COPY.planInvalid);
    const { data } = await axiosClient.post<ApiSuccess<unknown>>(suggestionEndpoint + '/route',
      { suggestion_id, station_id }, { timeout: calculationTimeoutMs });
    const route = segmentSchema.safeParse(data?.data);
    if (!data?.success || !route.success || route.data.station_id !== station_id || route.data.suggestion_id !== suggestion_id ||
        route.data.mode !== mode || route.data.segment !== (mode === 'NEARBY' ? 'ORIGIN_TO_STATION' : 'DESTINATION_TO_STATION'))
      throw new SuggestionResponseError(TRIP_COPY.invalidRoute);
    return route.data;
  },
  async preview(input: TripPlanInput) {
    const { data } = await axiosClient.post<ApiSuccess<TripPlanPreview>>('/v1/trips/preview', input, { timeout: calculationTimeoutMs });
    if (!data?.success) throw new SuggestionResponseError(TRIP_COPY.invalidRoute);
    if (input.source === 'suggested' && input.stops.length === 0) {
      const direct = directSchema.safeParse(data.data);
      if (!direct.success) throw new SuggestionResponseError(TRIP_COPY.invalidRoute);
      return direct.data;
    }
    return data.data;
  },
  async save(planId: string) {
    const { data } = await axiosClient.post<ApiSuccess<{ trip_id: string; route_plan_id: string }>>('/v1/trips', { plan_id: planId });
    if (!data?.success || !data.data?.trip_id || !data.data.route_plan_id) throw new SuggestionResponseError(TRIP_COPY.saveTripFailed);
    return data.data;
  },
  async progress(input: TripProgressInput) {
    const { data } = await axiosClient.post<ApiSuccess<TripPlanProgress>>('/v1/trips/progress', input, { timeout: calculationTimeoutMs });
    const verified = data?.success && verifiedProgress(data.data, input.stops);
    if (!verified) throw new SuggestionResponseError(TRIP_COPY.calculationFailed);
    return verified;
  },
};
