import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { MetricTile } from '@/src/components/base/MetricTile';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { spacing } from '@/src/constants/theme';
import { formatDate } from '../constants';
import { useMembership } from '../hooks';
import type { Membership } from '../types';

function quota(remaining: number, limit: number) {
  if (remaining == null || limit == null) return undefined;
  return 'Đã dùng ' + (limit - remaining) + ' / ' + limit + ' lượt';
}

export function MembershipOverview({ member }: { member: Membership }) {
  const colors = Colors[useColorScheme()];
  const vip = member.membership_type === 'VIP';
  const [openedAt] = useState(Date.now);
  const expired = !vip && member.vip_expires_at && Date.parse(member.vip_expires_at) <= openedAt;
  return <DriverCard variant="hero" style={{ backgroundColor: colors.membershipSurface }}>
    <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
      <Ionicons name={vip ? 'diamond' : 'card-outline'} size={22} color={colors.membershipAccent} />
      <ThemedText type="sectionTitle" style={{ flex: 1, color: colors.membershipAccent }}>
        {vip ? 'ChargeOps VIP' : 'Thành viên tiêu chuẩn'}
      </ThemedText>
    </View>
    {vip && <ThemedText type="label" style={{ color: colors.membershipAccent }}>VIP đang hoạt động</ThemedText>}
    {member.vip_expires_at && <ThemedText type="body" style={{ color: colors.membershipAccent }}>
      {expired ? 'VIP đã hết hạn ' : 'Hạn VIP '}{formatDate(member.vip_expires_at)}
    </ThemedText>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      <MetricTile density="compact" label="Miễn phí còn lại" value={member.free_remaining} unit="lượt"
        supportingText={quota(member.free_remaining, member.free_quota_limit)} />
      {vip && <MetricTile density="compact" label="VIP còn lại" tone="vip" value={member.vip_remaining} unit="lượt"
        supportingText={quota(member.vip_remaining, member.vip_quota_limit)} />}
    </View>
    {member.total_remaining != null && <ThemedText type="bodyStrong" style={{ color: colors.membershipAccent }}>
      Còn {member.total_remaining} lượt gợi ý
    </ThemedText>}
    {!!member.next_reset_at && <ThemedText type="caption" style={{ color: colors.membershipAccent }}>
      Làm mới lượt miễn phí · {formatDate(member.next_reset_at)}
    </ThemedText>}
  </DriverCard>;
}

export function MembershipCard() {
  const router = useRouter();
  const query = useMembership();
  return <View style={{ gap: spacing.sm }}>
    {query.data ? <MembershipOverview member={query.data} />
      : <DriverResults status={query.isError ? 'error' : 'loading'} retry={() => void query.refetch()} />}
    {query.data?.can_upgrade && <BaseButton variant="primary" label="Nâng cấp VIP" icon="diamond-outline" onPress={() => router.push('/vip')} />}
    <BaseButton variant="outline" label="Lịch sử thanh toán" icon="receipt-outline" onPress={() => router.push('/payment-history')} />
  </View>;
}
