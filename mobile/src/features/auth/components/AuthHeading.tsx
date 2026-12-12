import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, shadow, spacing } from '@/src/constants/theme';

export function AuthHeading({ title, description, icon, alignStart }: {
  title: string; description?: string; icon: keyof typeof Ionicons.glyphMap; alignStart?: boolean;
}) {
  const colors = Colors[useColorScheme()];
  const textAlign = alignStart ? 'left' : 'center';
  return (
    <View style={[styles.group, { alignItems: alignStart ? 'flex-start' : 'center' }]}>
      <View style={[styles.mark, { backgroundColor: colors.success, borderColor: colors.tint + '44', borderWidth: 1 }]}>
        <Ionicons name={icon} size={32} color={colors.tint} />
      </View>
      <ThemedText type="title" accessibilityRole="header" style={{ textAlign }}>{title}</ThemedText>
      {description && <ThemedText style={{ textAlign, color: colors.icon }}>{description}</ThemedText>}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.md, marginBottom: spacing.lg },
  mark: { ...shadow, width: 72, height: 72, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
});
