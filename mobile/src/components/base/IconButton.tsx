import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { Colors, Tones, type Tone } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { iconSize, radius, sizing } from '@/src/constants/theme';

export interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  onPress: () => void;
  variant?: 'ghost' | 'soft' | 'outline' | 'solid';
  tone?: Tone;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  selected?: boolean;
  showCheck?: boolean;
  style?: StyleProp<ViewStyle>;
}

const sizes = { sm: iconSize.small, md: iconSize.default, lg: iconSize.medium };

export function IconButton({ icon, accessibilityLabel, onPress, variant = 'ghost', tone = 'neutral',
  size = 'md', disabled = false, loading = false, selected, showCheck = true, style }: IconButtonProps) {
  const mode = useColorScheme();
  const colors = Colors[mode];
  const pair = Tones[mode][tone];
  const solid = variant === 'solid';
  const ink = disabled ? colors.disabledText : solid ? colors.textInverse : pair.foreground;
  const fill = disabled ? colors.disabledSurface : solid ? pair.foreground
    : variant === 'soft' || selected ? pair.background : variant === 'outline' ? colors.surface : 'transparent';
  const blocked = disabled || loading;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: blocked, busy: loading, selected }}
      onPress={blocked ? undefined : onPress} disabled={blocked}
      style={({ pressed }) => [
        styles.button, { backgroundColor: fill, borderColor: pair.border, borderWidth: variant === 'outline' ? 1 : 0 },
        style, styles.target, pressed && !blocked && { backgroundColor: solid ? fill : colors.pressedSurface, opacity: 0.85 },
      ]}>
      {loading ? <ActivityIndicator color={ink} /> : <Ionicons name={icon} size={sizes[size]} color={ink} />}
      {selected && showCheck && <Ionicons name="checkmark-circle" size={14} style={[styles.check, { backgroundColor: fill }]} color={ink} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, alignSelf: 'center' },
  target: { minWidth: sizing.touch, minHeight: sizing.touch },
  check: { position: 'absolute', top: 1, right: 1, borderRadius: radius.pill },
});
