import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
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
    <DriverScreen title="Tài khoản của tôi" description="Quản lý xe và tài khoản cá nhân">
      <DriverCard tone="success">
        <View style={styles.identity}>
          <View style={[styles.avatar, { backgroundColor: colors.tint }]}>
            <Ionicons name="person-outline" size={sizing.icon} color={colors.onTint} />
          </View>
          <View style={styles.name}>
            <ThemedText type="subtitle">{state.user.name}</ThemedText>
            <ThemedText>{state.user.email}</ThemedText>
          </View>
        </View>
      </DriverCard>
      <MembershipCard />
      <ThemedText type="defaultSemiBold">Quản lý tài khoản và xe điện</ThemedText>
      <DriverCard>
        <BaseButton label="Quản lý xe" icon="car-sport-outline" secondary onPress={() => router.push(VEHICLES_ROUTE)} />
      </DriverCard>
      <ThemedText type="defaultSemiBold">Tiện ích</ThemedText>
      <DriverCard>
        <BaseButton label="Trạm sạc yêu thích" icon="heart-outline" secondary onPress={() => router.push('/favorites')} />
      </DriverCard>
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      <BaseButton disabled={busy} label={busy ? AUTH_COPY.submitting : 'Đăng xuất tài khoản'} destructive icon="log-out-outline"
        onPress={() => void submit(logout)} />
    </DriverScreen>
  );
}
const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: sizing.touch, height: sizing.touch, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1 },
});
