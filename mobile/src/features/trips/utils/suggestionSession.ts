import type { TripSuggestion } from '../types/tripWorkflow';

export interface SuggestionSession {
  suggestion: TripSuggestion;
  hasDestination: boolean;
}

export const suggestionResultKey = (id: string) => ['trip-suggestion-result', id] as const;
