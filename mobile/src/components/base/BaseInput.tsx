import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';

interface Props extends TextInputProps { label: string; icon?: keyof typeof Ionicons.glyphMap; hideLabel?: boolean }

export function BaseInput({ label, icon, hideLabel, secureTextEntry, multiline, style, ...props }: Props) {
  const colors = Colors[useColorScheme()];
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.field}>
      {!hideLabel && <Text style={[styles.label, { color: colors.text }]}>{label}</Text>}
      <View style={[styles.control, { backgroundColor: colors.surface, borderColor: colors.outline }]}>
        {icon && <Ionicons name={icon} size={sizing.icon} color={colors.icon} />}
        <TextInput {...props} accessibilityLabel={label} multiline={multiline}
          secureTextEntry={secureTextEntry && !visible} placeholderTextColor={colors.icon}
          style={[styles.input, { color: colors.text }, multiline && styles.multiline, style]} />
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
  field: { gap: spacing.sm },
  label: { fontSize: typography.body, fontFamily: 'Inter_600SemiBold' },
  control: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.control, paddingHorizontal: spacing.md,
  },
  input: { flex: 1, minHeight: sizing.touch, fontSize: typography.body, fontFamily: 'Inter_400Regular' },
  multiline: { minHeight: 112, textAlignVertical: 'top', paddingVertical: spacing.md },
  visibility: { minWidth: sizing.touch, minHeight: sizing.touch, alignItems: 'center', justifyContent: 'center' },
});
