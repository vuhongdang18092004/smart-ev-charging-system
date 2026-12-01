import type { TripPlanPreview, TripSuggestion } from '../types/tripWorkflow';

export function tripPlanActions(mode: TripSuggestion['result']['mode'] | undefined, verifiedSource?: TripPlanPreview['source']) {
  const manual = mode === 'MULTI_STOP_REQUIRED';
  return { manual, save: manual && verifiedSource === 'manual' };
}
