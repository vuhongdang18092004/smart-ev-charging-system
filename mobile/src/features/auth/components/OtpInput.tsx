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
      <ThemedText type="label">Mã xác thực OTP</ThemedText>
      <View style={styles.inputFrame}>
        <TextInput accessibilityLabel="Mã xác thực OTP gồm 6 chữ số" value={value} editable={editable}
          onChangeText={(text) => onChange(text.replace(/[^0-9]/g, '').slice(0, length))}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          maxLength={length} keyboardType="number-pad" autoComplete="one-time-code" caretHidden
          underlineColorAndroid="transparent" style={styles.input} />
        {/* Keep the native input focusable beneath the display cells. */}
        <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={[styles.row, { backgroundColor: colors.surface }]}>
          {Array.from({ length }, (_, index) => {
            const active = focused && index === value.length;
            return (
              <View key={index}
                style={[
                  styles.cell,
                  {
                    backgroundColor: active ? colors.primarySurface : colors.surface,
                    borderColor: active ? colors.borderFocused : colors.borderStrong,
                    borderWidth: active ? 1.5 : 1,
                  },
                ]}>
                <ThemedText type="metric">{value[index] ?? '–'}</ThemedText>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  inputFrame: { position: 'relative' },
  row: { flexDirection: 'row', gap: spacing.xs, zIndex: 1 },
  cell: { flex: 1, minHeight: sizing.touch, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  input: { ...StyleSheet.absoluteFill, color: 'transparent', backgroundColor: 'transparent' },
});
