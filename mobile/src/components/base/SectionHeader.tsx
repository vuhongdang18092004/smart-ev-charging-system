import Ionicons from '@expo/vector-icons/Ionicons';
import { View, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import type { ReactNode } from 'react';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { iconSize, spacing } from '@/src/constants/theme';

export interface SectionHeaderProps {
  title: string;
  description?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  action?: ReactNode;
}

export function SectionHeader({ title, description, icon, action }: SectionHeaderProps) {
  const colors = Colors[useColorScheme()];
  return (
    <View style={styles.header}>
      {icon && <Ionicons name={icon} color={colors.primary} size={iconSize.medium} />}
      <View style={styles.copy}>
        <ThemedText type="sectionTitle" accessibilityRole="header">{title}</ThemedText>
        {!!description && <ThemedText type="body" style={{ color: colors.textSecondary }}>{description}</ThemedText>}
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  copy: { flexGrow: 1, flexShrink: 1, flexBasis: 140, gap: spacing.xs },
});
