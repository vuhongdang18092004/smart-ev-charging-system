import { axiosClient } from '@/src/lib/api/axiosClient';
import { ApiError } from '@/src/lib/api/apiError';
import type { ApiPage, ApiSuccess } from '@/src/types/api';
import type { Membership, Payment, VipPlan } from './types';

export const membershipService = {
  async current(signal?: AbortSignal) {
    return (await axiosClient.get<ApiSuccess<Membership>>('/membership/me', { signal })).data.data;
  },
  async plan(signal?: AbortSignal) {
    return (await axiosClient.get<ApiSuccess<VipPlan>>('/membership/plan', { signal })).data.data;
  },
  async create() {
    return (await axiosClient.post<ApiSuccess<Payment>>('/payments/vip')).data.data;
  },
  async order(id: string, signal?: AbortSignal) {
    return (await axiosClient.get<ApiSuccess<Payment>>(`/payments/${encodeURIComponent(id)}`, { signal })).data.data;
  },
  async update(id: string, action: 'cancel' | 'reconcile') {
    return (await axiosClient.post<ApiSuccess<Payment>>(`/payments/${encodeURIComponent(id)}/${action}`)).data.data;
  },
  async history(page: number, signal?: AbortSignal) {
    return (await axiosClient.get<ApiSuccess<ApiPage<Payment>>>('/payments/history', { params: { page, size: 20 }, signal })).data.data;
  },
};

export function paymentError(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'error.membership-vip-already-active': return 'Gói VIP của bạn vẫn còn hiệu lực.';
      case 'error.payment-not-configured':
      case 'error.payment-provider-unavailable': return 'PayOS tạm thời chưa khả dụng. Vui lòng thử lại.';
      case 'error.payment-invalid-status': return 'Trạng thái đơn đã thay đổi. Hãy kiểm tra lại đơn.';
      case 'error.not-found': return 'Không tìm thấy đơn thanh toán.';
    }
  }
  return 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.';
}
