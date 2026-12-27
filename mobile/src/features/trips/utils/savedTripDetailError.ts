import { ZodError } from 'zod';
import { ApiError } from '../../../lib/api/apiError';

export class SavedTripDataError extends Error {}

export function savedTripDetailErrorKind(error: unknown) {
  if (error instanceof ZodError || error instanceof SavedTripDataError) return 'response-validation';
  if (error instanceof ApiError) {
    if (error.status === 404) return 'not-found';
    if (error.status === 409) return 'conflict';
    if (error.status != null && error.status >= 500 && error.status < 600) return 'server';
    if (error.kind === 'network' || error.kind === 'timeout') return 'network';
  }
  return 'unexpected';
}

export const savedTripDetailErrorMessages = {
  'not-found': 'Không tìm thấy hành trình hoặc hành trình không còn tồn tại.',
  conflict: 'Dữ liệu hành trình đang có xung đột, vui lòng kiểm tra lại.',
  server: 'Máy chủ đang gặp sự cố, vui lòng thử lại.',
  network: 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối và thử lại.',
  'response-validation': 'Dữ liệu hành trình trả về không hợp lệ.',
  unexpected: 'Không thể tải hành trình. Vui lòng thử lại.',
};
