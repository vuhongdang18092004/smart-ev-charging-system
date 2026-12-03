export interface Membership {
  membership_type: 'FREE' | 'VIP';
  free_quota_limit: number;
  free_remaining: number;
  vip_quota_limit: number;
  vip_remaining: number;
  total_remaining: number;
  next_reset_at: string;
  vip_expires_at?: string | null;
  can_upgrade: boolean;
}

export interface VipPlan {
  plan_code: 'VIP';
  price_vnd: number;
  bonus_quota: number;
  duration_days: number;
}

export type PaymentStatus = 'CREATING' | 'PENDING' | 'PAID' | 'CANCELLED' | 'EXPIRED' | 'FAILED' | 'REVIEW_REQUIRED';

export interface Payment {
  payment_id: string;
  order_code: number;
  amount_vnd: number;
  description: string;
  status: PaymentStatus;
  qr_code?: string | null;
  checkout_url?: string | null;
  bank_bin?: string | null;
  account_number?: string | null;
  account_name?: string | null;
  expires_at: string;
  created_at: string;
  paid_at?: string | null;
  fulfilled_at?: string | null;
}
