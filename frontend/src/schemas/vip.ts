import { z } from "zod";
import { PAYMENT_LABELS, VIP_PRICE_MAX } from "@/constants/vip";

export const vipPriceInput = z.string().trim().regex(/^\d+$/).transform(Number).pipe(
  z.number().int().positive().max(VIP_PRICE_MAX),
);
export const paymentStatus = z.enum(Object.keys(PAYMENT_LABELS) as (keyof typeof PAYMENT_LABELS)[]);
