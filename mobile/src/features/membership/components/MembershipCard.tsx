import { useRouter } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { formatDate } from '../constants';
import { useMembership } from '../hooks';

export function MembershipCard() {
  const router = useRouter();
  const query = useMembership();
  const member = query.data;
  return <DriverCard tone={member?.membership_type === 'VIP' ? 'success' : undefined}>
    <ThemedText type="subtitle">{member?.membership_type === 'VIP' ? 'ChargeOps VIP' : 'Gói thành viên'}</ThemedText>
    {!member ? <DriverResults status={query.isError ? 'error' : 'loading'} retry={() => void query.refetch()} /> : <>
      <ThemedText type="defaultSemiBold">{member.membership_type} · Còn {member.total_remaining} lượt gợi ý</ThemedText>
      <ThemedText>Miễn phí {member.free_remaining}/{member.free_quota_limit} lượt</ThemedText>
      {member.membership_type === 'VIP' && <ThemedText>VIP {member.vip_remaining}/{member.vip_quota_limit} lượt</ThemedText>}
      <ThemedText>Đặt lại lượt miễn phí {formatDate(member.next_reset_at)}</ThemedText>
      {member.vip_expires_at && <ThemedText>VIP hết hạn {formatDate(member.vip_expires_at)}</ThemedText>}
      {member.can_upgrade && <BaseButton label="Nâng cấp VIP" onPress={() => router.push('/vip')} />}
    </>}
    <BaseButton secondary label="Lịch sử thanh toán" icon="receipt-outline" onPress={() => router.push('/payment-history')} />
  </DriverCard>;
}
