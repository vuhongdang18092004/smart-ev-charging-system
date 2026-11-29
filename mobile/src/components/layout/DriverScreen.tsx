import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, shadow, sizing, spacing } from '@/src/constants/theme';

export function DriverScreen({ title, description, children, insetTop = true, refreshControl }: {
  title: string;
  description?: string;
  children: ReactNode;
  insetTop?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}) {
  const colors = Colors[useColorScheme()];
  return (
    <SafeAreaView edges={insetTop ? ['top', 'left', 'right', 'bottom'] : ['left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        <View style={styles.content}>
          <ThemedText type="title" accessibilityRole="header">{title}</ThemedText>
          {description ? <ThemedText style={{ color: colors.icon }}>{description}</ThemedText> : null}
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function DriverCard({ children, tone = 'surface' }: { children: ReactNode; tone?: 'surface' | 'subtle' | 'success' }) {
  const colors = Colors[useColorScheme()];
  return <View style={[styles.card, { backgroundColor: colors[tone] }]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  content: { gap: spacing.lg, width: '100%', maxWidth: sizing.contentMax, alignSelf: 'center' },
  card: { ...shadow, borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
});
