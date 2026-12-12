import { formatVnd } from "@/src/lib/formatVnd";
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { DriverEmpty, DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, spacing } from '@/src/constants/theme';
import { QUERY, formatDate, statuses } from '../constants';
import { membershipService } from '../service';

export function PaymentHistoryScreen() {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: [...QUERY.history, page],
    queryFn: ({ signal }) => membershipService.history(page, signal),
  });
  return <DriverScreen insetTop={false}>
    {query.isError || !query.data ? <DriverResults status={query.isError ? 'error' : 'loading'} retry={() => void query.refetch()} />
      : <>
        {!query.data.content.length && <DriverEmpty icon="receipt-outline" message="Chưa có giao dịch thanh toán." />}
        {query.data.content.map((order) => <DriverCard key={order.payment_id} style={styles.card}>
          <Pressable style={({ pressed }) => [styles.order, pressed && { backgroundColor: colors.subtle }]}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/vip-payment', params: { id: order.payment_id } })}>
            <ThemedText type="defaultSemiBold">{formatVnd(order.amount_vnd)}</ThemedText>
            <ThemedText style={{ color: colors.icon }}>Đơn {order.order_code} · {formatDate(order.created_at)}</ThemedText>
            <ThemedText style={[styles.status, { color: order.status === 'PAID' ? colors.tint : colors.icon,
              backgroundColor: order.status === 'PAID' ? colors.success : colors.subtle }]}>
              {statuses[order.status]}
            </ThemedText>
          </Pressable>
        </DriverCard>)}
        <DriverPagination page={page} totalPages={query.data.total_pages} onChange={setPage} />
      </>}
  </DriverScreen>;
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  order: { padding: spacing.lg, gap: spacing.xs },
  status: { alignSelf: 'flex-start', borderRadius: radius.pill, paddingHorizontal: spacing.sm },
});
