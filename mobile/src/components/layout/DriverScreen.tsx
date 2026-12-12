import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, shadow, sizing, spacing } from '@/src/constants/theme';

export function DriverScreen({ title, description, headerRight, children, insetTop = true, refreshControl }: {
  title?: string;
  description?: string;
  headerRight?: ReactNode;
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
          {(title || description || headerRight) && <View style={styles.headerRow}>
            <View style={styles.headerText}>
              {title ? <ThemedText type="title" accessibilityRole="header">{title}</ThemedText> : null}
              {description ? <ThemedText style={{ color: colors.icon }}>{description}</ThemedText> : null}
            </View>
            {headerRight}
          </View>}
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function DriverCard({ children, tone = 'surface', style }: {
  children: ReactNode;
  tone?: 'surface' | 'subtle' | 'success';
  style?: StyleProp<ViewStyle>;
}) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const borderColor = tone === 'success' ? colors.tint + '44' : colors.outline;
  return (
    <View style={[
      styles.card,
      colorScheme === 'light' && styles.lightShadow,
      { backgroundColor: colors[tone], borderColor },
      style,
    ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  content: { gap: spacing.lg, width: '100%', maxWidth: sizing.contentMax, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  headerText: { flex: 1, gap: spacing.xs },
  card: { borderRadius: radius.card, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  lightShadow: { ...shadow },
});
