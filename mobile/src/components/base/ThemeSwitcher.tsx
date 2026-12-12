import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';
import { useAppTheme, type ThemePreference } from '@/src/providers/ThemeProvider';

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: 'system', label: 'Hệ thống', icon: 'phone-portrait-outline' },
  { value: 'light', label: 'Sáng', icon: 'sunny-outline' },
  { value: 'dark', label: 'Tối', icon: 'moon-outline' },
];

export function ThemeSegmentedControl() {
  const { preference, colorScheme, setPreference } = useAppTheme();
  const colors = Colors[colorScheme];

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel="Chế độ giao diện"
      style={[styles.track, { backgroundColor: colors.subtle, borderColor: colors.outline }]}
    >
      {THEME_OPTIONS.map((option) => {
        const active = preference === option.value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`Giao diện ${option.label}`}
            onPress={() => setPreference(option.value)}
            style={({ pressed }) => [
              styles.segment,
              active && { backgroundColor: colors.surface, borderColor: colors.outline, borderWidth: 1 },
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name={option.icon}
              size={16}
              color={active ? colors.tint : colors.icon}
            />
            <ThemedText
              style={[
                styles.segmentLabel,
                { color: active ? colors.text : colors.icon, fontFamily: active ? 'Inter_600SemiBold' : 'Inter_400Regular' },
              ]}
            >
              {option.label}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

export function QuickThemeToggle() {
  const { colorScheme, setPreference } = useAppTheme();
  const colors = Colors[colorScheme];
  const isDark = colorScheme === 'dark';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={isDark ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
      onPress={() => setPreference(isDark ? 'light' : 'dark')}
      style={({ pressed }) => [
        styles.quickButton,
        { backgroundColor: colors.surface, borderColor: colors.outline },
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={isDark ? 'sunny-outline' : 'moon-outline'}
        size={sizing.icon}
        color={colors.tint}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.control,
    borderWidth: 1,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.control - 2,
    paddingHorizontal: spacing.sm,
  },
  segmentLabel: {
    fontSize: typography.caption,
  },
  quickButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.75 },
});
