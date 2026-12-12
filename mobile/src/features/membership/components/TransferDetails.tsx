import { View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { formatVnd } from '@/src/lib/formatVnd';
import { TRANSFER_COPY as copy } from '../constants';
import type { Payment } from '../types';

export function TransferDetails({ order }: { order: Payment }) {
  return <>
    {order.bank_bin && <TransferField label={copy.bankBin} value={order.bank_bin} />}
    {order.account_number && <TransferField label={copy.accountNumber} value={order.account_number} copyable />}
    {order.account_name && <TransferField label={copy.accountName} value={order.account_name} />}
    <TransferField label={copy.amount} value={formatVnd(order.amount_vnd)} copyable />
    <TransferField label={copy.description} value={order.description} copyable />
    <ThemedText>{copy.hint}</ThemedText>
  </>;
}

function TransferField({ label, value, copyable }: { label: string; value: string; copyable?: boolean }) {
  return <View>
    <ThemedText>{label}</ThemedText>
    <ThemedText type="defaultSemiBold" selectable={copyable}>{value}</ThemedText>
  </View>;
}
