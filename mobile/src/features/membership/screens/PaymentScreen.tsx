import { PaymentBadge } from '../components/PaymentBadge';
import { formatVnd } from "@/src/lib/formatVnd";
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { z } from 'zod';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { VietQr } from '../components/VietQr';
import { TransferDetails } from '../components/TransferDetails';
import { PAYMENT_POLL_MS, QUERY, formatDate } from '../constants';
import { useVipPlan } from '../hooks';
import { checkoutLink, fulfilled, pollable } from '../payment-state';
import { membershipService, paymentError } from '../service';
import type { Payment } from '../types';
import { ContextHelp } from '@/src/features/help/HelpScreens';

export function PaymentScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const parsed = z.uuid().safeParse(id);
  return parsed.success ? <PaymentOrder key={parsed.data} id={parsed.data} />
    : <DriverScreen insetTop={false}><ThemedText>Đơn thanh toán không hợp lệ.</ThemedText></DriverScreen>;
}

function PaymentOrder({ id }: { id: string }) {
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => {
    setFocused(true);
    return () => setFocused(false);
  }, []));
  const cache = useQueryClient();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const refreshed = useRef(false);
  const enabled = focused && foreground && !busy;
  const query = useQuery({
    queryKey: QUERY.payment(id),
    queryFn: ({ signal }) => membershipService.order(id, signal),
    enabled,
    staleTime: 0,
    retry: false,
    refetchInterval: (current) => enabled && pollable(current.state.data) ? PAYMENT_POLL_MS : false,
    refetchIntervalInBackground: false,
  });
  const order = query.data;
  const success = fulfilled(order);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!enabled) void cache.cancelQueries({ queryKey: QUERY.payment(id), exact: true });
  }, [cache, enabled, id]);

  useEffect(() => {
    if (!success || refreshed.current) return;
    refreshed.current = true;
    void cache.invalidateQueries({ queryKey: QUERY.membership }, { cancelRefetch: false });
    void cache.invalidateQueries({ queryKey: QUERY.history });
  }, [cache, success]);

  async function check(action?: 'cancel' | 'reconcile') {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await cache.cancelQueries({ queryKey: QUERY.payment(id), exact: true });
      if (action) {
        const updated = await membershipService.update(id, action);
        cache.setQueryData(QUERY.payment(id), updated);
        void cache.invalidateQueries({ queryKey: QUERY.history });
      } else {
        const updated = await membershipService.order(id);
        cache.setQueryData(QUERY.payment(id), updated);
      }
    } catch (failure) { setError(paymentError(failure)); }
    finally { lock.current = false; setBusy(false); }
  }

  if (success && order) return <PaymentSuccess order={order} />;
  const url = checkoutLink(order?.checkout_url);

  return <DriverScreen insetTop={false}>
    <ContextHelp category="payment" />
    {!order ? <DriverResults status={query.isError ? 'error' : 'loading'} retry={() => void check()} /> : <DriverCard variant="outlined">
      <PaymentBadge order={order} />
      <ThemedText type="label">ChargeOps VIP · PayOS</ThemedText>
      <ThemedText type="metricLarge">{order.amount_vnd == null ? '—' : formatVnd(order.amount_vnd)}</ThemedText>
      {order.status !== 'PENDING' && !!order.description && <ThemedText type="body">{order.description}</ThemedText>}
      {order.status === 'REVIEW_REQUIRED' && <ThemedText>Đơn đang được đối soát. Vui lòng chờ kết quả xác nhận.</ThemedText>}
      <ThemedText selectable type="bodyStrong">Mã đơn {order.order_code}</ThemedText>
      <ThemedText type="caption">Hết hạn {formatDate(order.expires_at)}</ThemedText>
      {order.status === 'PENDING' && <>
        <Countdown expires={order.expires_at} active={focused && foreground} />
        {order.qr_code && <VietQr payload={order.qr_code} />}
        <TransferDetails order={order} />
        {url && <BaseButton variant="primary" icon="open-outline" disabled={busy} label="Mở PayOS" onPress={() => {
          void Linking.openURL(url).catch(() => setError('Không mở được trang thanh toán PayOS.'));
        }} />}
        <BaseButton variant="destructiveSoft" disabled={busy} label="Hủy thanh toán" onPress={() => Alert.alert('Hủy đơn thanh toán?',
          'PayOS sẽ kiểm tra trạng thái trước khi hủy.', [
            { text: 'Quay lại', style: 'cancel' },
            { text: 'Hủy đơn', style: 'destructive', onPress: () => void check('cancel') },
          ])} />
      </>}
      {(error || query.isError) && <ThemedText accessibilityRole="alert">{error || 'Chưa cập nhật được trạng thái đơn.'}</ThemedText>}
      <BaseButton variant="outline" loading={busy} icon="refresh" disabled={busy} label={busy ? 'Đang kiểm tra…' : 'Làm mới trạng thái'} onPress={() => void check()} />
      {pollable(order) && <BaseButton variant="ghost" disabled={busy} label="Kiểm tra lại với PayOS" onPress={() => void check('reconcile')} />}
    </DriverCard>}
    {!order && !!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
  </DriverScreen>;
}

function Countdown({ expires, active }: { expires: string; active: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  const seconds = Math.max(0, Math.ceil((Date.parse(expires) - now) / 1000));
  return <ThemedText>{seconds > 0 ? `Thời gian dự kiến còn ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
    : 'Đã tới giờ hết hạn dự kiến. Đang chờ trạng thái từ máy chủ.'}</ThemedText>;
}

function PaymentSuccess({ order }: { order: Payment }) {
  const router = useRouter();
  const member = useQuery({ queryKey: QUERY.membership, queryFn: ({ signal }) => membershipService.current(signal),
    refetchOnMount: 'always' });
  const plan = useVipPlan();
  return <DriverScreen title="Thanh toán thành công!" insetTop={false}>
    <DriverCard variant="hero" tone="brand">
      <PaymentBadge order={order} />
      <ThemedText type="subtitle">Bạn đã nâng cấp lên ChargeOps VIP.</ThemedText>
      <ThemedText>Mã đơn {order.order_code} · {formatVnd(order.amount_vnd)}</ThemedText>
      {plan.data?.bonus_quota != null && <ThemedText>Hạn mức bổ sung của gói hiện tại · {plan.data.bonus_quota} lượt gợi ý VIP.</ThemedText>}
      {member.isFetching ? <ThemedText>Đang cập nhật lượt gợi ý…</ThemedText>
        : member.isError ? <BaseButton secondary label="Tải lại lượt gợi ý" onPress={() => void member.refetch()} />
        : member.data && <>
          {member.data.total_remaining != null && <ThemedText>Còn {member.data.total_remaining} lượt gợi ý.</ThemedText>}
          {member.data.vip_expires_at && <ThemedText>VIP hết hạn {formatDate(member.data.vip_expires_at)}</ThemedText>}
        </>}
      <BaseButton label="Tiếp tục sử dụng" onPress={() => router.dismissTo('/profile')} />
    </DriverCard>
  </DriverScreen>;
}
