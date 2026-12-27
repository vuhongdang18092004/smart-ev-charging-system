import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { ThemeSegmentedControl } from '@/src/components/base/ThemeSwitcher';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { useAuthForm } from '@/src/features/auth/hooks/useAuthForm';
import { VEHICLES_ROUTE } from '@/src/features/vehicles/constants';
import { MembershipCard } from '@/src/features/membership/components/MembershipCard';
import { useAuth } from '@/src/providers/AuthProvider';

export function ProfileScreen() {
  const { width, fontScale } = useWindowDimensions();
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const { state, logout } = useAuth();
  const { busy, error, submit } = useAuthForm();
  if (state.status !== 'authenticated') return null;
  const initial = Array.from(state.user.name.trim())[0]?.toUpperCase();
  const destinations = [
    ['Quản lý xe điện', 'car-sport-outline', VEHICLES_ROUTE],
    ['Hành trình đã lưu', 'trail-sign-outline', '/saved-trips'],
    ['Trạm sạc yêu thích', 'heart-outline', '/favorites'],
    ['Trung tâm trợ giúp', 'help-circle-outline', '/help/index'],
  ] as const;
  return (
    <DriverScreen fixedHeader tabScreen title="Tài khoản của tôi" description="Quản lý xe, tiện ích và giao diện ứng dụng">
      <DriverCard variant="hero" tone="brand">
        <View style={[styles.identity, (width < 350 || fontScale >= 1.3) && styles.stacked]}>
          <View style={[styles.avatar, { backgroundColor: colors.tint }]}>
            <ThemedText type="subtitle" style={{ color: colors.onTint }}>
              {initial || <Ionicons name="person" size={22} color={colors.onTint} />}
            </ThemedText>
          </View>
          <View style={styles.name}>
            <ThemedText type="sectionTitle">{state.user.name}</ThemedText>
            <ThemedText type="body" style={{ color: colors.textSecondary }}>{state.user.email}</ThemedText>
          </View>
        </View>
      </DriverCard>

      <DriverCard density="compact">
        <ThemedText type="sectionTitle">Hoạt động của tôi</ThemedText>
        {destinations.map(([label, icon, route]) => (
          <Pressable key={route} accessibilityRole="button" accessibilityLabel={label} onPress={() => router.push(route)}
            style={({ pressed }) => [styles.item, pressed && { backgroundColor: colors.pressedSurface }]}>
            <Ionicons name={icon} color={colors.primary} size={sizing.icon} />
            <ThemedText type="bodyStrong" style={{ flex: 1 }}>{label}</ThemedText>
            <Ionicons name="chevron-forward" color={colors.icon} size={sizing.icon} />
          </Pressable>
        ))}
      </DriverCard>
      <MembershipCard />

      <DriverCard>
        <View style={styles.sectionHeader}>
          <Ionicons name="color-palette-outline" size={sizing.icon} color={colors.tint} />
          <ThemedText type="defaultSemiBold">Giao diện hiển thị</ThemedText>
        </View>
        <ThemeSegmentedControl />
      </DriverCard>

      {!!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
      <BaseButton loading={busy} disabled={busy} variant="destructiveSoft" label={busy ? AUTH_COPY.submitting : 'Đăng xuất tài khoản'} icon="log-out-outline"
        onPress={() => void submit(logout)} />
    </DriverScreen>
  );
}
const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  item: { minHeight: sizing.touch, alignItems: 'center', flexDirection: 'row', gap: spacing.md, borderRadius: radius.control },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  avatar: { minWidth: sizing.touch, minHeight: sizing.touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  name: { flexShrink: 1, gap: spacing.xs },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
});
