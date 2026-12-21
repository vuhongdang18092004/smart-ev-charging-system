import { Pressable, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Tones, type Tone } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing } from '@/src/constants/theme';

export interface ChoiceChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  tone?: Tone;
  compact?: boolean;
  disabled?: boolean;
}

export function ChoiceChip({ label, selected, onPress, icon, tone, compact, disabled = false }: ChoiceChipProps) {
  const mode = useColorScheme();
  const colors = Colors[mode];
  const pair = tone && Tones[mode][tone];
  const ink = disabled ? colors.disabledText : selected ? pair?.foreground ?? colors.onTint : colors.text;
  const glyph = selected && (tone || icon || compact) ? 'checkmark' : icon;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled }}
      hitSlop={{ top: 2, bottom: 2 }} disabled={disabled} onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: disabled ? colors.disabledSurface : selected ? pair?.background ?? colors.tint : colors.surface,
          borderColor: selected ? pair?.border ?? colors.tint : tone ? colors.borderStrong : colors.outline,
        },
        (tone || icon || compact) && { minHeight: sizing.touch, minWidth: sizing.touch },
        compact && { paddingHorizontal: spacing.sm },
        pressed && !disabled && styles.pressed,
      ]}>
      {glyph && <Ionicons name={glyph} size={16} color={ink} />}
      <ThemedText type={compact ? 'label' : 'defaultSemiBold'} style={{ color: ink, flexShrink: 1 }}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', maxWidth: '100%', alignItems: 'center', gap: spacing.xs, minHeight: sizing.touch - 4, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: spacing.lg },
  pressed: { opacity: 0.75 },
});
