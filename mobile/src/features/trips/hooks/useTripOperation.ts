import { useRef, useState } from 'react';
import { ApiError, describeApiError } from '@/src/lib/api/apiError';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import { SuggestionResponseError } from '../services/tripWorkflowService';
import { SuggestionInputError } from '../utils/tripSuggestionInput';

const log = createDevLogger('TripSuggestion');

export function useTripOperation(onQuotaRejected?: () => void) {
  const active = useRef(false);
  const [error, setError] = useState('');

  async function run(operation: 'suggest' | 'preview' | 'save', action: () => Promise<void>, fallback: string) {
    if (active.current) return;
    active.current = true;
    setError('');
    try { await action(); }
    catch (failure) {
      if (operation === 'suggest' && failure instanceof ApiError && failure.code === 'error.suggestion-quota-exhausted') {
        onQuotaRejected?.();
        return;
      }
      const details = describeApiError(failure);
      const kind = failure instanceof SuggestionInputError ? 'input-validation'
        : failure instanceof SuggestionResponseError ? 'response-validation' : details.kind;
      const message = failure instanceof ApiError
        ? tripErrorMessage(failure.code) ?? (failure.status === 404 && operation !== 'suggest' ? copy.previewExpired : fallback)
        : failure instanceof Error ? failure.message : fallback;
      log.warn('operation failed', { ...details, kind, operation });
      log.debug('mapped error to UI', { kind, operation, ui: message === fallback ? 'fallback' : 'specific' });
      setError(message);
    } finally { active.current = false; }
  }

  return { run, error, setError };
}

function tripErrorMessage(code?: string) {
  switch (code) {
    case 'error.trip-plan-invalid': return copy.planInvalid;
    case 'error.suggestion-map-unavailable':
    case 'error.suggestion-map-auth':
    case 'error.suggestion-map-timeout': return copy.mapUnavailable;
    case 'error.suggestion-map-invalid': return copy.invalidRoute;
    case 'error.suggestion-unreachable': return copy.unreachable;
    case 'error.suggestion-trip-invalid':
    case 'error.suggestion-vehicle-invalid':
    case 'error.invalid-search-radius':
    case 'error.invalid-request': return copy.invalidParameters;
  }
}
