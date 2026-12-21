import { StatusBadge } from '@/src/components/base/StatusBadge';
import { statuses } from '../constants';
import { fulfilled } from '../payment-state';
import type { Payment } from '../types';

export function PaymentBadge({ order }: { order: Payment }) {
  const status = order.status;
  const confirmed = fulfilled(order);
  const awaiting = status === 'PAID' && !confirmed;
  return <StatusBadge label={awaiting ? 'Đã thanh toán, đang xác nhận quyền VIP' : statuses[status]}
    tone={confirmed ? 'success' : status === 'FAILED' ? 'danger'
      : status === 'EXPIRED' || status === 'CANCELLED' ? 'neutral' : 'warning'}
    icon={confirmed ? 'checkmark-circle' : status === 'FAILED' || status === 'CANCELLED' ? 'close-circle'
      : status === 'REVIEW_REQUIRED' ? 'alert-circle' : 'time-outline'} />;
}
