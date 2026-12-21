import Ionicons from '@expo/vector-icons/Ionicons';
import { View, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors, Tones, type Tone } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { iconSize, radius, spacing } from '@/src/constants/theme';

export interface MetricTileProps {
  label: string;
  value?: string | number | null;
  unit?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: Tone;
  supportingText?: string;
  density?: 'compact' | 'regular';
}

export function MetricTile({ label, value, unit, icon, tone = 'neutral', supportingText, density }: MetricTileProps) {
  const mode = useColorScheme();
  const pair = Tones[mode][tone];
  const missing = value == null || (typeof value === 'number' ? !Number.isFinite(value) : !value.trim());
  const compact = density === 'compact';
  return (
    <View style={[styles.tile, { backgroundColor: pair.background, padding: compact ? spacing.sm : spacing.md }]}>
      <View style={styles.line}>
        {icon && <Ionicons name={icon} size={iconSize.default} color={pair.foreground} />}
        <ThemedText type="label" style={{ flexShrink: 1, color: pair.foreground }}>{label}</ThemedText>
      </View>
      <View style={styles.line}>
        <ThemedText type={compact ? 'metric' : 'metricLarge'} accessibilityLabel={missing ? 'Chưa có dữ liệu' : undefined}
          style={{ maxWidth: '100%', color: Colors[mode].textPrimary }}>{missing ? '—' : value}</ThemedText>
        {!missing && !!unit && <ThemedText type="unit" style={{ color: pair.foreground, flexShrink: 1 }}>{unit}</ThemedText>}
      </View>
      {!!supportingText && <ThemedText type="caption" style={{ color: pair.foreground }}>{supportingText}</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexShrink: 1, flexBasis: '46%', minWidth: 0, maxWidth: '100%', borderRadius: radius.card, gap: spacing.xs },
  line: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
});
