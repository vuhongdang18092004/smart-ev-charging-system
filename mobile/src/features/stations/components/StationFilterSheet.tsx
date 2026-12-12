import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { radius, spacing } from '@/src/constants/theme';

import { defaultStationFilters, type StationFilters } from '@/src/store/stationFilterStore';

const options = [
  { key: 'openOnly', label: 'Đang mở' },
  { key: 'publicOnly', label: 'Trạm công cộng' },
  { key: 'freeParking', label: 'Đỗ xe miễn phí' },
] as const;

export function StationFilterSheet({ visible, filters, onChange, onClose, onApply }: {
  visible: boolean; filters: StationFilters; onChange: (filters: StationFilters) => void;
  onClose: () => void; onApply: () => void;
}) {
  const colors = Colors[useColorScheme()];
  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} accessible={false} />
        <SafeAreaView accessibilityViewIsModal edges={['left', 'right', 'bottom']}
          style={[styles.sheet, { backgroundColor: colors.surface, borderColor: colors.outline, borderTopWidth: 1 }]}>
          <View style={[styles.handle, { backgroundColor: colors.outline }]} />
          <ThemedText type="title" accessibilityRole="header">Bộ lọc tìm trạm</ThemedText>
          <View style={styles.options}>
            {options.map(({ key, label }) => <ChoiceChip key={key} label={label} selected={filters[key]}
              onPress={() => onChange({ ...filters, [key]: !filters[key] })} />)}
          </View>
          <View style={styles.options}>
            <BaseButton label="Đặt lại" icon="refresh" secondary onPress={() => onChange(defaultStationFilters)} />
            <BaseButton label="Áp dụng" icon="checkmark" style={styles.grow} onPress={onApply} />
          </View>
          <BaseButton label="Đóng bộ lọc" secondary onPress={onClose} />
        </SafeAreaView>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(9, 14, 26, 0.52)' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, padding: spacing.xl, paddingTop: spacing.md, gap: spacing.lg },
  handle: { width: 40, height: 4, borderRadius: radius.pill, alignSelf: 'center', marginBottom: spacing.xs },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  grow: { flexGrow: 1 },
});
