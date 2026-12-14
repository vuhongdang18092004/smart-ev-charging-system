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

  async function run(operation: 'suggest' | 'preview' | 'progress' | 'save', action: () => Promise<void>, fallback: string) {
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
        ? operation === 'progress' && failure.code === 'error.trip-plan-invalid'
          ? 'Trạm hoặc cổng sạc không còn phù hợp, hoặc thiếu dữ liệu giá và công suất. Hãy kiểm tra lại.'
          : failure.kind === 'network' ? 'Mất kết nối mạng. Hãy kiểm tra kết nối và thử lại.'
          : failure.kind === 'timeout' ? 'Yêu cầu quá thời gian chờ. Hãy thử lại.'
          : operation === 'save' && failure.code === 'error.trip-preview-not-found'
          ? 'Phương án đã hết hiệu lực. Hãy xác minh lại trước khi lưu.'
          : tripErrorMessage(failure.code) ?? (failure.status === 404 && operation !== 'suggest' ? copy.previewExpired : fallback)
        : operation === 'progress' && failure instanceof SuggestionResponseError
          ? 'Dữ liệu chặng trả về không hợp lệ. Hãy thử xác minh lại.'
          : failure instanceof Error ? failure.message : fallback;
      log.warn('operation failed', { ...details, kind, operation });
      log.debug('mapped error to UI', { kind, operation, ui: message === fallback ? 'fallback' : 'specific' });
      setError(message);
    } finally { active.current = false; }
  }

  return { run, error, setError };
}

export function tripErrorMessage(code?: string) {
  switch (code) {
    case 'error.route-start-unreachable': return 'Không xác định được điểm đầu chặng trên mạng đường bộ. Hãy kiểm tra lại vị trí.';
    case 'error.route-end-unreachable': return 'Không tìm được đường đến điểm cuối chặng. Hãy chọn vị trí gần đường giao thông.';
    case 'error.route-provider-unknown': return 'Dịch vụ bản đồ không tính được tuyến này. Vui lòng thử lại.';
    case 'error.too-many-attempts': return 'Bạn đã xem quá nhiều tuyến. Vui lòng đợi một phút.';
    case 'error.trip-preview-not-found': return copy.previewExpired;
    case 'error.trip-plan-invalid': return copy.planInvalid;
    case 'error.trip-map-quota': return 'Dịch vụ bản đồ đã hết hạn mức tính tuyến. Hãy thử lại sau.';
    case 'error.suggestion-map-unavailable':
    case 'error.suggestion-map-auth':
      return copy.mapUnavailable;
    case 'error.suggestion-map-timeout': return 'Dịch vụ bản đồ phản hồi chậm. Vui lòng thử lại.';
    case 'error.suggestion-map-invalid': return copy.invalidRoute;
    case 'error.suggestion-unreachable': return copy.unreachable;
    case 'error.suggestion-trip-invalid':
    case 'error.suggestion-vehicle-invalid':
    case 'error.invalid-search-radius':
    case 'error.invalid-request': return copy.invalidParameters;
  }
}
