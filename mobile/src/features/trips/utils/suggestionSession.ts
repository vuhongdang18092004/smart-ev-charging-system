import type { Coordinates, TripSuggestion } from '../types/tripWorkflow';

export interface SuggestionSession {
  expiresAt: number;
  suggestion: TripSuggestion;
  origin: Coordinates;
  destination: Coordinates | null;
  searchRadiusKm: number;
  hasDestination: boolean;
}

export const suggestionResultKey = (id: string) => ['trip-suggestion-result', id] as const;

export const previewPrefix = ['trip-station-preview'] as const;
export const sessionLifetime = 10 * 60_000;
