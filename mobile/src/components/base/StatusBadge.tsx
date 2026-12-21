import Ionicons from '@expo/vector-icons/Ionicons';
import { View, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Tones, type Tone } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { iconSize, radius, spacing } from '@/src/constants/theme';

export interface StatusBadgeProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: Tone;
  compact?: boolean;
}

export function StatusBadge({ label, icon, tone = 'neutral', compact }: StatusBadgeProps) {
  const pair = Tones[useColorScheme()][tone];
  return (
    <View accessible accessibilityLabel={label} style={[styles.badge, {
      backgroundColor: pair.background, borderColor: pair.border, paddingVertical: compact ? 2 : spacing.xs,
    }]}>
      {icon && <Ionicons name={icon} size={iconSize.small} color={pair.foreground} />}
      <ThemedText type={compact ? 'caption' : 'label'} style={{ color: pair.foreground, flexShrink: 1 }}>{label}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { maxWidth: '100%', alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center',
    gap: spacing.xs, borderRadius: radius.pill, paddingHorizontal: spacing.sm, borderWidth: StyleSheet.hairlineWidth },
});
