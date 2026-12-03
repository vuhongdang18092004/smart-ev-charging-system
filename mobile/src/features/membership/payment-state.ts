import type { Payment } from './types';

export function fulfilled(order?: Payment) {
  return order?.status === 'PAID' && Boolean(order.fulfilled_at);
}

export function pollable(order?: Payment) {
  return !!order && (order.status === 'CREATING' || order.status === 'PENDING'
    || (order.status === 'PAID' && !fulfilled(order)));
}

export function qrBytes(payload: string) {
  const bytes = encodeURIComponent(payload).replace(/%([0-9A-F]{2})/g,
    (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  return Uint8Array.from(bytes, (character) => character.charCodeAt(0));
}

export function checkoutLink(value?: string | null) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'pay.payos.vn' && !url.username && !url.password
      ? url.href : undefined;
  } catch { return undefined; }
}
