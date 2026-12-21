import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, spacing } from '@/src/constants/theme';

export function AuthHeading({ title, description, icon }: {
  title: string; description?: string; icon: keyof typeof Ionicons.glyphMap;
}) {
  const colors = Colors[useColorScheme()];
  return (
    <View style={styles.group}>
      <View style={styles.brand}>
        <View style={[styles.mark, { backgroundColor: colors.primarySurface }]}>
          <Ionicons name={icon} size={22} color={colors.primary} />
        </View>
        <ThemedText type="cardTitle" style={{ color: colors.primary }}>ChargeOps</ThemedText>
      </View>
      <ThemedText type="screenTitle" accessibilityRole="header">{title}</ThemedText>
      {!!description && <ThemedText type="body" style={{ color: colors.textSecondary }}>{description}</ThemedText>}
    </View>
  );
}

export function AuthAlert({ message }: { message: string }) {
  const colors = Colors[useColorScheme()];
  return <View style={{ backgroundColor: colors.dangerSurface, padding: spacing.md, borderRadius: radius.control }}>
    <ThemedText accessibilityRole="alert" type="body" style={{ color: colors.danger }}>{message}</ThemedText>
  </View>;
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mark: { width: 40, height: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
});
