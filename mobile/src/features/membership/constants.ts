import type { PaymentStatus } from './types';

export const statuses: Record<PaymentStatus, string> = {
  CREATING: 'Đang tạo đơn', PENDING: 'Chờ thanh toán', PAID: 'Đã thanh toán',
  CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn', FAILED: 'Thất bại', REVIEW_REQUIRED: 'Cần đối soát',
};

export const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const date = new Intl.DateTimeFormat('vi-VN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh',
});
export const formatDate = (value: string) => date.format(new Date(value));
export const QUERY = {
  membership: ['membership'] as const,
  plan: ['vip-plan'] as const,
  payment: (id: string) => ['payment', id] as const,
  history: ['payment-history'] as const,
};
export const PAYMENT_POLL_MS = 4_000;
export const TRANSFER_COPY = {
  bankBin: 'Mã ngân hàng (BIN)',
  accountNumber: 'Số tài khoản nhận',
  accountName: 'Chủ tài khoản nhận',
  amount: 'Số tiền chuyển (VNĐ)',
  description: 'Nội dung chuyển khoản',
  hint: 'Nhấn giữ số tài khoản, số tiền hoặc nội dung chuyển khoản rồi chọn Sao chép.',
};
