import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { radius, spacing, typography } from '@/src/constants/theme';
import { formatDate } from '../constants';
import { useMembership } from '../hooks';

export function MembershipCard() {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const query = useMembership();
  const member = query.data;
  const isVip = member?.membership_type === 'VIP';

  return (
    <DriverCard tone={isVip ? 'success' : 'surface'}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Ionicons name={isVip ? 'sparkles' : 'card-outline'} size={20} color={colors.tint} />
          <ThemedText type="subtitle">{isVip ? 'ChargeOps VIP' : 'Gói thành viên'}</ThemedText>
        </View>
        {member && (
          <View style={[styles.badge, { backgroundColor: isVip ? colors.tint : colors.subtle }]}>
            <ThemedText style={[styles.badgeText, { color: isVip ? colors.onTint : colors.text }]}>
              {member.membership_type}
            </ThemedText>
          </View>
        )}
      </View>

      {!member ? (
        <DriverResults status={query.isError ? 'error' : 'loading'} retry={() => void query.refetch()} />
      ) : (
        <>
          <View style={[styles.quotaBox, { backgroundColor: colors.subtle }]}>
            <ThemedText type="defaultSemiBold" style={{ color: colors.tint }}>
              Còn {member.total_remaining} lượt gợi ý
            </ThemedText>
            <ThemedText style={{ color: colors.icon }}>
              Miễn phí {member.free_remaining}/{member.free_quota_limit} lượt
              {isVip ? ` · VIP ${member.vip_remaining}/${member.vip_quota_limit} lượt` : ''}
            </ThemedText>
          </View>
          <ThemedText style={{ color: colors.icon }}>Đặt lại lượt miễn phí: {formatDate(member.next_reset_at)}</ThemedText>
          {member.vip_expires_at && (
            <ThemedText style={{ color: colors.icon }}>VIP hết hạn: {formatDate(member.vip_expires_at)}</ThemedText>
          )}
          {member.can_upgrade && (
            <BaseButton label="Nâng cấp VIP" icon="sparkles-outline" onPress={() => router.push('/vip')} />
          )}
        </>
      )}
      <BaseButton secondary label="Lịch sử thanh toán" icon="receipt-outline" onPress={() => router.push('/payment-history')} />
    </DriverCard>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  badgeText: { fontSize: typography.caption, fontFamily: 'Inter_700Bold' },
  quotaBox: { borderRadius: radius.control, padding: spacing.md, gap: spacing.xs },
});
