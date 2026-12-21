import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';

export interface BaseInputProps extends TextInputProps {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  hideLabel?: boolean;
  helperText?: string;
  errorText?: string;
  disabled?: boolean;
  density?: 'compact' | 'regular';
  trailingAction?: ReactNode;
}

export function BaseInput({ label, icon, hideLabel, secureTextEntry, multiline, style, onFocus, onBlur,
  helperText, errorText, disabled, density, trailingAction, ...props }: BaseInputProps) {
  const colors = Colors[useColorScheme()];
  const locked = !!disabled || props.editable === false;
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {!hideLabel && <Text style={[styles.label, { color: colors.text }]}>{label}</Text>}
      <View style={[
        styles.control,
        {
          backgroundColor: disabled ? colors.disabledSurface : colors.surface,
          paddingHorizontal: density === 'compact' ? spacing.sm : spacing.md,
          borderColor: errorText ? colors.danger : focused ? colors.borderFocused : density ? colors.borderStrong : colors.outline,
          borderWidth: focused ? 1.5 : 1,
        },
      ]}>
        {icon && <Ionicons name={icon} size={sizing.icon} color={focused ? colors.tint : colors.icon} />}
        <TextInput
          {...props}
          editable={disabled ? false : props.editable}
          accessibilityLabel={props.accessibilityLabel ?? label}
          accessibilityHint={errorText || props.accessibilityHint || helperText}
          accessibilityState={{ ...props.accessibilityState, disabled: locked || props.accessibilityState?.disabled }}
          multiline={multiline}
          secureTextEntry={secureTextEntry && !visible}
          placeholderTextColor={props.placeholderTextColor ?? colors.icon}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, { color: disabled ? colors.disabledText : colors.text }, multiline && styles.multiline, style]}
        />
        {secureTextEntry && (
          <Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            disabled={locked} onPress={() => setVisible(!visible)} style={styles.visibility}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={sizing.icon} color={colors.icon} />
          </Pressable>
        )}
        {trailingAction && <View pointerEvents={disabled ? 'none' : 'auto'}
          accessibilityElementsHidden={disabled} importantForAccessibility={disabled ? 'no-hide-descendants' : 'auto'}>
          {trailingAction}
        </View>}
      </View>
      {errorText ? <Text accessibilityRole="alert" style={[styles.hint, { color: colors.danger }]}>{errorText}</Text>
        : helperText ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{helperText}</Text> : null}
    </View>
  );
}
const styles = StyleSheet.create({
  hint: { fontFamily: 'Inter_400Regular', fontSize: typography.caption, lineHeight: 18 },
  field: { gap: spacing.xs + 2 },
  label: { fontSize: typography.body, fontFamily: 'Inter_600SemiBold' },
  control: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    borderRadius: radius.control, paddingHorizontal: spacing.md,
  },
  input: { flex: 1, minHeight: sizing.touch, fontSize: typography.body, fontFamily: 'Inter_400Regular' },
  multiline: { minHeight: 112, textAlignVertical: 'top', paddingVertical: spacing.md },
  visibility: { minWidth: sizing.touch, minHeight: sizing.touch, alignItems: 'center', justifyContent: 'center' },
});
