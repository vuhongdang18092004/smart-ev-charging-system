import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { radius, sizing, spacing } from '@/src/constants/theme';

export function DiscoverySheet({ title, visible, close, reset, apply, tall, children }: {
  title: string; visible: boolean; close: () => void; reset: () => void;
  apply: () => void; tall?: boolean; children: ReactNode;
}) {
  const colors = Colors[useColorScheme()];
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
    <View style={styles.backdrop}>
      <SafeAreaView edges={['bottom']} style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.outline, borderTopWidth: 1 }, tall && styles.tall]}>
        <View style={[styles.handle, { backgroundColor: colors.outline }]} />
        <View style={[styles.header, { borderBottomColor: colors.outline }]}>
          <Pressable accessibilityRole="button" onPress={reset} style={styles.control}><ThemedText style={{ color: colors.tint }}>Đặt lại</ThemedText></Pressable>
          <ThemedText type="subtitle">{title}</ThemedText>
          <Pressable accessibilityRole="button" accessibilityLabel="Đóng" onPress={close} style={styles.control}>
            <Ionicons name="close-outline" size={24} color={colors.text} />
          </Pressable>
        </View>
        <ScrollView style={tall ? styles.body : styles.compactBody} contentContainerStyle={styles.content}>{children}</ScrollView>
        <View style={styles.footer}><BaseButton label="Áp dụng" onPress={apply} /></View>
      </SafeAreaView>
    </View>
  </Modal>;
}

export function DiscoveryChip({ label, selected, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  const colors = Colors[useColorScheme()];
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled: !onPress }} disabled={!onPress}
    onPress={onPress} style={[styles.chip, { borderColor: selected ? colors.tint : colors.outline,
      backgroundColor: selected ? colors.tint : colors.surface, opacity: onPress ? 1 : 0.5 }]}>
    <ThemedText style={selected ? { color: colors.onTint } : undefined}>{label}</ThemedText>
  </Pressable>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(9, 14, 26, 0.52)' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, maxHeight: '88%' },
  handle: { width: 40, height: 4, borderRadius: radius.pill, alignSelf: 'center', marginTop: spacing.sm },
  tall: { height: '85%' }, body: { flex: 1 }, compactBody: { flexGrow: 0, flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  control: { minHeight: sizing.touch, minWidth: 62, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, gap: spacing.lg },
  footer: { padding: spacing.lg },
  chip: { minHeight: sizing.touch, borderRadius: radius.pill, borderWidth: 1, justifyContent: 'center', paddingHorizontal: spacing.md },
});
