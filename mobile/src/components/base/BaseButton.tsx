import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';

interface Props {
  label: string;
  onPress?: () => void;
  disabled?: boolean;
  secondary?: boolean;
  destructive?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
}

export function BaseButton({ label, onPress, disabled, secondary, destructive, icon, style }: Props) {
  const unavailable = disabled || !onPress;
  const colors = Colors[useColorScheme()];
  const backgroundColor = destructive ? colors.dangerSurface : secondary ? colors.subtle : colors.tint;
  const color = destructive ? colors.danger : secondary ? colors.text : colors.onTint;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: unavailable }}
      disabled={unavailable} onPress={onPress}
      style={({ pressed }) => [styles.button, { backgroundColor }, style, (unavailable || pressed) && styles.dimmed]}>
      {icon && <Ionicons name={icon} size={sizing.icon} color={color} />}
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: sizing.touch, justifyContent: 'center', alignItems: 'center', flexDirection: 'row',
    gap: spacing.sm, borderRadius: radius.control, padding: spacing.md,
  },
  dimmed: { opacity: 0.58 },
  label: { fontSize: typography.body, fontFamily: 'Inter_700Bold', textAlign: 'center', flexShrink: 1 },
});
