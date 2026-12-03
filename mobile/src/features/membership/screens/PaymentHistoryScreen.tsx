import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { QUERY, formatDate, money, statuses } from '../constants';
import { membershipService } from '../service';

export function PaymentHistoryScreen() {
  const router = useRouter();
  const [page, setPage] = useState(0);
  const query = useQuery({
    queryKey: [...QUERY.history, page],
    queryFn: ({ signal }) => membershipService.history(page, signal),
  });
  return <DriverScreen title="Lịch sử thanh toán">
    {query.isError || !query.data ? <DriverResults status={query.isError ? 'error' : 'loading'} retry={() => void query.refetch()} />
      : <>
        {!query.data.content.length && <ThemedText>Chưa có giao dịch thanh toán.</ThemedText>}
        {query.data.content.map((order) => <DriverCard key={order.payment_id}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Xem đơn ${order.order_code}`}
            onPress={() => router.push({ pathname: '/vip-payment', params: { id: order.payment_id } })}>
            <ThemedText type="defaultSemiBold">Đơn {order.order_code} · {money.format(order.amount_vnd)}</ThemedText>
            <ThemedText>{formatDate(order.created_at)} · {statuses[order.status]}</ThemedText>
          </Pressable>
        </DriverCard>)}
        <DriverPagination page={page} totalPages={query.data.total_pages} onChange={setPage} />
      </>}
  </DriverScreen>;
}
