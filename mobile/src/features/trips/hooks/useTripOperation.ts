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
      const ui = failure instanceof ApiError
        ? failure.code === 'error.trip-plan-invalid' ? 'plan-invalid' : failure.status === 404 ? 'preview-expired' : 'fallback'
        : failure instanceof Error ? 'local-message' : 'fallback';
      log.warn('operation failed', { ...details, kind, operation });
      log.debug('mapped error to UI', { kind, operation, ui });
      setError(ui === 'plan-invalid' ? copy.planInvalid : ui === 'preview-expired' ? copy.previewExpired
        : ui === 'local-message' && failure instanceof Error ? failure.message : fallback);
    } finally { active.current = false; }
  }

  return { run, error, setError };
}
