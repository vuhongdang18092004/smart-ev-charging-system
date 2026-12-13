import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { spacing } from '@/src/constants/theme';

export function TripMapControls({ list, locate, fit, itinerary, locating, compact }: {
  list: () => void; locate: () => void; fit: () => void; itinerary?: () => void;
  locating: boolean; compact: boolean;
}) {
  const colors = Colors[useColorScheme()];
  const button = (name: keyof typeof Ionicons.glyphMap, label: string, action: () => void) =>
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={action}
      style={({ pressed }) => [styles.button, { backgroundColor: pressed ? colors.success : colors.surface }]}>
      <Ionicons name={name} size={22} color={colors.tint} />
    </Pressable>;
  return <View style={[styles.group, compact && styles.row]}>
    {button('list', 'Danh sách trạm', list)}
    {itinerary && button('git-branch-outline', 'Hành trình đã chọn', itinerary)}
    {button(locating ? 'hourglass-outline' : 'locate-outline', 'Định vị GPS', locate)}
    {button('scan-outline', 'Xem toàn tuyến', fit)}
  </View>;
}

const styles = StyleSheet.create({
  group: { position: 'absolute', bottom: 48, right: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row' },
  button: { width: 44, height: 44, borderRadius: 22, elevation: 4, alignItems: 'center', justifyContent: 'center' },
});
