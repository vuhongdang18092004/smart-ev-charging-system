import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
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
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const { state, logout } = useAuth();
  const { busy, error, submit } = useAuthForm();
  if (state.status !== 'authenticated') return null;
  return (
    <DriverScreen fixedHeader tabScreen title="Tài khoản của tôi" description="Quản lý xe, tiện ích và giao diện ứng dụng">
      <DriverCard tone="success">
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: colors.tint }]}>
            <ThemedText type="subtitle" style={{ color: colors.onTint }}>
              {state.user.name.slice(0, 1).toUpperCase()}
            </ThemedText>
          </View>
          <View style={styles.name}>
            <ThemedText type="subtitle">{state.user.name}</ThemedText>
            <ThemedText style={{ color: colors.icon }}>{state.user.email}</ThemedText>
          </View>
        </View>
      </DriverCard>

      <MembershipCard />

      <DriverCard>
        <View style={styles.sectionHeader}>
          <Ionicons name="color-palette-outline" size={sizing.icon} color={colors.tint} />
          <ThemedText type="defaultSemiBold">Giao diện hiển thị</ThemedText>
        </View>
        <ThemeSegmentedControl />
      </DriverCard>

      <DriverCard>
        <ThemedText type="defaultSemiBold">Quản lý và tiện ích</ThemedText>
        <BaseButton label="Quản lý xe điện" icon="car-sport-outline" secondary onPress={() => router.push(VEHICLES_ROUTE)} />
        <BaseButton label="Hành trình đã lưu" icon="trail-sign-outline" secondary onPress={() => router.push('/saved-trips')} />
        <BaseButton label="Trạm sạc yêu thích" icon="heart-outline" secondary onPress={() => router.push('/favorites')} />
      </DriverCard>

      {!!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
      <BaseButton disabled={busy} label={busy ? AUTH_COPY.submitting : 'Đăng xuất tài khoản'} destructive icon="log-out-outline"
        onPress={() => void submit(logout)} />
    </DriverScreen>
  );
}
const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: sizing.touch, height: sizing.touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, gap: 2 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
});
