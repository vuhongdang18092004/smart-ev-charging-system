import Ionicons from '@expo/vector-icons/Ionicons';
import { ActivityIndicator, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing, textStyles, typography } from '@/src/constants/theme';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'soft' | 'ghost' | 'destructive' | 'destructiveSoft';

export interface BaseButtonProps {
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  trailingIcon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  secondary?: boolean;
  destructive?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

function paint(c: typeof Colors.light, variant: ButtonVariant, pressed: boolean) {
  const surface = pressed ? c.pressedSurface : c.surface;
  switch (variant) {
    case 'primary': return [pressed ? c.primaryPressed : c.primary, c.onPrimary];
    case 'secondary': return [c.secondary, c.onSecondary, c.borderSecondary];
    case 'outline': return [surface, c.textPrimary, c.borderStrong];
    case 'soft': return [c.primarySurface, c.textPrimary];
    case 'ghost': return [pressed ? surface : 'transparent', c.textPrimary];
    case 'destructive': return [c.danger, c.textInverse];
    case 'destructiveSoft': return [c.dangerSurface, c.danger];
  }
}

export function BaseButton({ label, onPress, disabled, secondary, destructive, icon, style, variant,
  size, trailingIcon, loading = false, fullWidth, accessibilityLabel }: BaseButtonProps) {
  const unavailable = !!disabled || loading || !onPress;
  const c = Colors[useColorScheme()];
  // An explicit variant wins. Otherwise retain the original destructive > secondary > primary styles.
  const legacy = destructive ? [c.dangerSurface, c.danger, c.danger + '33']
    : secondary ? [c.surface, c.text, c.outline] : [c.tint, c.onTint];
  const [backgroundColor, color, borderColor] = variant ? paint(c, variant, false) : legacy;
  const ink = variant && unavailable && !loading ? c.disabledText : color;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: unavailable, busy: loading }}
      disabled={unavailable} onPress={unavailable ? undefined : onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, borderColor: borderColor ?? 'transparent', borderWidth: borderColor ? 1 : 0 },
        (variant || size) && { minWidth: sizing.touch, maxWidth: '100%' },
        size === 'sm' && { paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
        size === 'lg' && { minHeight: 56, paddingHorizontal: spacing.inset },
        fullWidth !== undefined && { alignSelf: fullWidth ? 'stretch' : 'flex-start' },
        style,
        unavailable && !loading && (variant ? { backgroundColor: c.disabledSurface } : styles.disabled),
        pressed && !unavailable && (variant ? {
          backgroundColor: paint(c, variant, true)[0], opacity: 0.92,
        } : styles.pressed),
      ]}>
      {loading ? <ActivityIndicator color={ink} accessible={false} />
        : icon && <Ionicons name={icon} size={sizing.icon} color={ink} />}
      <Text style={[styles.label, variant && textStyles.button, { color: ink }]}>{label}</Text>
      {trailingIcon && <Ionicons name={trailingIcon} size={sizing.icon} color={ink} />}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: sizing.touch, justifyContent: 'center', alignItems: 'center', flexDirection: 'row',
    gap: spacing.sm, borderRadius: radius.control, paddingHorizontal: spacing.lg, paddingVertical: spacing.md,
  },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.82, transform: [{ scale: 0.99 }] },
  label: { fontSize: typography.body, fontFamily: 'Inter_700Bold', textAlign: 'center', flexShrink: 1 },
});
