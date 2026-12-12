import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';

interface Props extends TextInputProps { label: string; icon?: keyof typeof Ionicons.glyphMap; hideLabel?: boolean }

export function BaseInput({ label, icon, hideLabel, secureTextEntry, multiline, style, onFocus, onBlur, ...props }: Props) {
  const colors = Colors[useColorScheme()];
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {!hideLabel && <Text style={[styles.label, { color: colors.text }]}>{label}</Text>}
      <View style={[
        styles.control,
        {
          backgroundColor: colors.surface,
          borderColor: focused ? colors.tint : colors.outline,
          borderWidth: focused ? 1.5 : 1,
        },
      ]}>
        {icon && <Ionicons name={icon} size={sizing.icon} color={focused ? colors.tint : colors.icon} />}
        <TextInput
          {...props}
          accessibilityLabel={label}
          multiline={multiline}
          secureTextEntry={secureTextEntry && !visible}
          placeholderTextColor={colors.icon}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[styles.input, { color: colors.text }, multiline && styles.multiline, style]}
        />
        {secureTextEntry && (
          <Pressable accessibilityRole="button" accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => setVisible(!visible)} style={styles.visibility}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={sizing.icon} color={colors.icon} />
          </Pressable>
        )}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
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
