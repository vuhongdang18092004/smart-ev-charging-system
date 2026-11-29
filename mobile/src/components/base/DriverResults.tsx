import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { BaseButton } from './BaseButton';

export function DriverResults({ status, retry }: { status: 'loading' | 'error'; retry: () => void }) {
  if (status === 'loading') return <ActivityIndicator accessibilityLabel={DRIVER_COPY.loading} />;
  return (
    <View style={styles.actions}>
      <ThemedText accessibilityRole="alert">{DRIVER_COPY.error}</ThemedText>
      <BaseButton label={DRIVER_COPY.retry} onPress={retry} />
    </View>
  );
}

export function DriverPagination({ page, totalPages, onChange }: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages < 2 && page === 0) return null;
  return (
    <View style={styles.actions}>
      <ThemedText>{DRIVER_COPY.page(page + 1, Math.max(page + 1, totalPages))}</ThemedText>
      <BaseButton label={DRIVER_COPY.previous} disabled={page === 0} onPress={() => onChange(page - 1)} />
      <BaseButton label={DRIVER_COPY.next} disabled={page + 1 >= totalPages} onPress={() => onChange(page + 1)} />
    </View>
  );
}

const styles = StyleSheet.create({ actions: { gap: 8 } });
