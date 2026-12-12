import { Pressable, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, sizing, spacing } from '@/src/constants/theme';

export function ChoiceChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = Colors[useColorScheme()];
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? colors.tint : colors.surface,
          borderColor: selected ? colors.tint : colors.outline,
        },
        pressed && styles.pressed,
      ]}>
      <ThemedText type="defaultSemiBold" style={{ color: selected ? colors.onTint : colors.text }}>{label}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: sizing.touch - 4, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1, paddingHorizontal: spacing.lg },
  pressed: { opacity: 0.75 },
});
