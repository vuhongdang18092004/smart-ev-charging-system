import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { Colors, Tones, type Tone } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { elevation, radius, shadow, sizing, spacing } from '@/src/constants/theme';

export function DriverScreen({
  title, description, headerRight, children, insetTop = true, refreshControl, fixedHeader = false, tabScreen = false,
}: {
  title?: string;
  description?: string;
  headerRight?: ReactNode;
  children: ReactNode;
  insetTop?: boolean;
  fixedHeader?: boolean;
  tabScreen?: boolean;
  refreshControl?: React.ReactElement<RefreshControlProps>;
}) {
  const colors = Colors[useColorScheme()];
  const edges: Edge[] = insetTop ? ['top', 'left', 'right'] : ['left', 'right'];
  if (!tabScreen) edges.push('bottom');
  const header = title || description || headerRight ? (
    <View style={styles.headerRow}>
      <View style={styles.headerText}>
        {title ? <ThemedText type="title" accessibilityRole="header">{title}</ThemedText> : null}
        {description ? <ThemedText style={{ color: colors.icon }}>{description}</ThemedText> : null}
      </View>
      {headerRight}
    </View>
  ) : null;
  return (
    <SafeAreaView edges={edges} style={[styles.screen, { backgroundColor: colors.background }]}>
      {fixedHeader && header && (
        <View style={styles.fixedHeader}>
          <View style={styles.content}>{header}</View>
        </View>
      )}
      <ScrollView style={fixedHeader || tabScreen ? styles.screen : undefined}
        contentContainerStyle={[tabScreen ? styles.tabScroll : styles.scroll, fixedHeader && header && styles.belowHeader]}
        keyboardShouldPersistTaps="handled" refreshControl={refreshControl}>
        <View style={styles.content}>
          {!fixedHeader && header}
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export interface DriverCardProps {
  variant?: 'default' | 'outlined' | 'elevated' | 'flat' | 'soft' | 'hero' | 'selected';
  density?: 'compact' | 'regular' | 'spacious';
  children: ReactNode;
  tone?: 'surface' | 'subtle' | Tone;
  style?: StyleProp<ViewStyle>;
}

export function DriverCard({ children, tone = 'surface', style, variant, density }: DriverCardProps) {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];
  const legacy = tone === 'surface' || tone === 'subtle' || tone === 'success';
  const themed = variant === 'soft' || variant === 'hero' || variant === 'selected' || !legacy;
  const accentTone = tone === 'surface' || tone === 'subtle'
    ? variant === 'selected' ? 'selected' : 'brand' : tone;
  const raised = variant === 'elevated';
  const backgroundColor = themed ? Tones[colorScheme][accentTone].background : raised ? colors.surfaceElevated : colors[tone];
  const borderColor = variant === 'selected' ? Tones[colorScheme][accentTone].border : variant === 'outlined' ? colors.borderStrong
    : tone === 'success' ? colors.tint + '44' : colors.outline;
  return (
    <View style={[
      styles.card,
      colorScheme === 'light' && (!variant || variant === 'default') && styles.lightShadow,
      raised && colorScheme === 'light' && elevation.raised,
      { backgroundColor, borderColor },
      variant === 'flat' && { borderWidth: 0 },
      variant === 'hero' && { borderRadius: radius.hero },
      variant === 'selected' && { borderWidth: 2 },
      density === 'compact' && { padding: spacing.md, gap: spacing.sm },
      density === 'spacious' && { padding: spacing.xl, gap: spacing.lg },
      style,
    ]}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fixedHeader: { flexShrink: 0, paddingHorizontal: spacing.lg, paddingTop: spacing.lg, paddingBottom: spacing.md },
  belowHeader: { paddingTop: spacing.lg - spacing.md },
  tabScroll: { flexGrow: 1, padding: spacing.lg },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xxl },
  content: { gap: spacing.lg, width: '100%', maxWidth: sizing.contentMax, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  headerText: { flex: 1, gap: spacing.xs },
  card: { borderRadius: radius.card, borderWidth: 1, padding: spacing.lg, gap: spacing.sm },
  lightShadow: { ...shadow },
});
