import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing } from '@/src/constants/theme';

const length = 6;

export function OtpInput({ value, onChange, editable }: { value: string; onChange: (value: string) => void; editable: boolean }) {
  const colors = Colors[useColorScheme()];
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <ThemedText type="defaultSemiBold">Mã xác thực OTP</ThemedText>
      <View style={styles.row}>
        {Array.from({ length }, (_, index) => (
          <View key={index} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
            style={[styles.cell, { backgroundColor: focused && index === value.length ? colors.success : colors.subtle }]}>
            <ThemedText type="subtitle">{value[index] ?? '–'}</ThemedText>
          </View>
        ))}
        <TextInput accessibilityLabel="Mã xác thực OTP gồm 6 chữ số" value={value} editable={editable}
          onChangeText={(text) => onChange(text.replace(/[^0-9]/g, '').slice(0, length))}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          maxLength={length} keyboardType="number-pad" autoComplete="one-time-code" caretHidden style={styles.input} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  row: { position: 'relative', flexDirection: 'row', gap: spacing.sm },
  cell: { flex: 1, minHeight: sizing.touch, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  input: { ...StyleSheet.absoluteFill, color: 'transparent', backgroundColor: 'transparent' },
});
