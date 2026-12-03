import axiosClient from "@/lib/axios-client";
import { VIP_API, VIP_PAGE_SIZE } from "@/constants/vip";
import type { AdminPayment, PaymentStatus, VipPrice } from "@/types/vip";

export const vipService = {
  async config(signal?: AbortSignal) {
    const response = await axiosClient.get<{ data: VipPrice }>(VIP_API.config, { signal });
    return response.data.data;
  },
  async update(vip_price_vnd: number) {
    const response = await axiosClient.patch<{ data: VipPrice }>(VIP_API.config, { vip_price_vnd });
    return response.data.data;
  },
  async payments(page: number, status: PaymentStatus | "", signal: AbortSignal) {
    const response = await axiosClient.get<{ data: { content: AdminPayment[]; total_pages: number } }>(
      VIP_API.payments, { params: { page: page - 1, size: VIP_PAGE_SIZE, status: status || undefined }, signal },
    );
    return response.data.data;
  },
};
