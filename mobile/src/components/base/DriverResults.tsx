import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, spacing } from '@/src/constants/theme';
import { BaseButton } from './BaseButton';

export function DriverEmpty({ message, icon, title, description, action }: {
  message?: string;
  title?: string;
  description?: string;
  action?: ReactNode;
  icon: ComponentProps<typeof Ionicons>['name'];
}) {
  const colors = Colors[useColorScheme()];
  return (
    <View style={[styles.empty, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.subtle }]} accessible={false}>
        <Ionicons name={icon} size={24} color={colors.tint} />
      </View>
      {!!title && <ThemedText type="cardTitle" style={styles.emptyText}>{title}</ThemedText>}
      {!!(description || message) && <ThemedText accessibilityLiveRegion="polite" style={[styles.emptyText, { color: colors.icon }]}>
        {description || message}
      </ThemedText>}
      {action}
    </View>
  );
}

export function DriverResults({ status, retry, message }: {
  status: 'loading' | 'error'; retry?: () => void; message?: string;
}) {
  const colors = Colors[useColorScheme()];
  if (status === 'loading') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="small" color={colors.tint} accessibilityLabel={message ?? DRIVER_COPY.loading} />
        <ThemedText style={{ color: colors.icon }}>{message ?? DRIVER_COPY.loading}</ThemedText>
      </View>
    );
  }
  return (
    <View style={[styles.errorBox, { backgroundColor: colors.dangerSurface, borderColor: colors.danger + '33' }]}>
      <Ionicons name="alert-circle-outline" size={20} color={colors.danger} accessible={false} />
      <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{message ?? DRIVER_COPY.error}</ThemedText>
      {retry && <BaseButton label={DRIVER_COPY.retry} icon="refresh-outline" secondary onPress={retry} />}
    </View>
  );
}

export function DriverPagination({ page, totalPages, onChange }: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  const colors = Colors[useColorScheme()];
  if (totalPages < 2 && page === 0) return null;
  return (
    <View style={styles.pagination}>
      <BaseButton label={DRIVER_COPY.previous} secondary style={styles.pageBtn} disabled={page === 0} onPress={() => onChange(page - 1)} />
      <View style={[styles.pageBadge, { backgroundColor: colors.subtle, borderColor: colors.outline }]}>
        <ThemedText type="defaultSemiBold">{DRIVER_COPY.page(page + 1, Math.max(page + 1, totalPages))}</ThemedText>
      </View>
      <BaseButton label={DRIVER_COPY.next} secondary style={styles.pageBtn} disabled={page + 1 >= totalPages} onPress={() => onChange(page + 1)} />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: spacing.md, padding: spacing.xl, borderWidth: 1, borderRadius: radius.card },
  emptyIcon: { padding: spacing.sm, borderRadius: radius.pill },
  emptyText: { textAlign: 'center' },
  loading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.lg },
  errorBox: { borderRadius: radius.card, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  pagination: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  pageBtn: { flex: 1 },
  pageBadge: { borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2 },
});
