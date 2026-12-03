import type { EMAIL_STATUS_LABELS, PAYMENT_LABELS } from "@/constants/vip";

export type PaymentStatus = keyof typeof PAYMENT_LABELS;
export interface VipPrice { vip_price_vnd: number }
export interface AdminPayment {
  user_id: string;
  driver_name?: string | null;
  driver_email?: string | null;
  confirmation_email_status?: Exclude<keyof typeof EMAIL_STATUS_LABELS, "UNKNOWN"> | null;
  confirmation_email_sent_at?: string | null;
  payment: {
    payment_id: string;
    order_code: number;
    amount_vnd: number;
    description: string;
    status: PaymentStatus;
    created_at: string;
    expires_at: string;
    paid_at?: string | null;
    fulfilled_at?: string | null;
  };
}
