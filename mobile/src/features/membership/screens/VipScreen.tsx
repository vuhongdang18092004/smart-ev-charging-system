import { formatVnd } from "@/src/lib/formatVnd";
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { QUERY } from '../constants';
import { useMembership, useVipPlan } from '../hooks';
import { membershipService, paymentError } from '../service';

export function VipScreen() {
  const router = useRouter();
  const cache = useQueryClient();
  const member = useMembership();
  const plan = useVipPlan();
  const create = useMutation({ mutationFn: membershipService.create });
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function upgrade() {
    if (active.current) return;
    active.current = true;
    setBusy(true);
    setError('');
    try {
      const fresh = await member.refetch({ throwOnError: true });
      if (!fresh.data?.can_upgrade) {
        setError('Tài khoản hiện chưa đủ điều kiện nâng cấp VIP.');
        return;
      }
      const order = await create.mutateAsync();
      cache.setQueryData(QUERY.payment(order.payment_id), order);
      void cache.invalidateQueries({ queryKey: QUERY.history });
      router.replace({ pathname: '/vip-payment', params: { id: order.payment_id } });
    } catch (failure) { setError(paymentError(failure)); }
    finally { active.current = false; setBusy(false); }
  }

  return <DriverScreen title="ChargeOps VIP" insetTop={false}>
    {!member.data || !plan.data ? <DriverResults status={member.isError || plan.isError ? 'error' : 'loading'}
      retry={() => { void member.refetch(); void plan.refetch(); }} /> : <DriverCard>
      <ThemedText type="subtitle">{formatVnd(plan.data.price_vnd)}</ThemedText>
      <ThemedText>Cộng thêm {plan.data.bonus_quota} lượt gợi ý, hiệu lực {plan.data.duration_days} ngày.</ThemedText>
      <ThemedText>Giữ nguyên lượt miễn phí. Gói VIP không tự động gia hạn.</ThemedText>
      <ThemedText>Hiện còn {member.data.total_remaining} lượt gợi ý.</ThemedText>
      {member.data.can_upgrade && <ThemedText>Dự kiến {member.data.free_remaining + plan.data.bonus_quota} lượt sau kích hoạt.</ThemedText>}
      {!member.data.can_upgrade && <ThemedText>VIP đang có hiệu lực.</ThemedText>}
      {error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      <BaseButton label={busy ? 'Đang tạo đơn…' : 'Nâng cấp VIP'} disabled={busy || !member.data.can_upgrade}
        onPress={() => void upgrade()} />
    </DriverCard>}
  </DriverScreen>;
}
