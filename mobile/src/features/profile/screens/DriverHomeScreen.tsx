import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { VEHICLE_COPY, VEHICLES_ROUTE } from '@/src/features/vehicles/constants';

import { useDriverVehicles } from '@/src/features/vehicles/hooks/useVehicles';
import { useVehicleStore } from '@/src/store/vehicleStore';
import { useAuth } from '@/src/providers/AuthProvider';

export function DriverHomeScreen() {
  const router = useRouter();
  const { state } = useAuth();
  const colors = Colors[useColorScheme()];
  const { data: vehicles } = useDriverVehicles();
  const selection = useVehicleStore((value) => value.selection);
  const [keyword, setKeyword] = useState('');
  if (state.status !== 'authenticated') return null;
  const vehicle = selection?.driverId === state.user.id
    ? vehicles?.find((item) => item.id === selection.vehicleId) : undefined;

  function search() {
    router.push({ pathname: '/stations', params: { q: keyword.trim() } });
  }

  return (
    <DriverScreen title={AUTH_COPY.greeting(state.user.name)} description="Tìm trạm sạc thông minh">
      <DriverCard>
        <View style={styles.heading}>
          <View style={[styles.tile, { backgroundColor: colors.subtle }]}>
            <Ionicons name="car-sport-outline" size={sizing.icon} color={colors.tint} />
          </View>
          <View style={styles.title}>
            <ThemedText type="subtitle">{vehicle?.name ?? VEHICLE_COPY.title}</ThemedText>
            <ThemedText style={{ color: colors.icon }}>{vehicle?.vehicle_option ? [vehicle.vehicle_option.brand_name, vehicle.vehicle_option.model].join(" ") : "Xem xe và thông số sạc"}</ThemedText>
          </View>
        </View>
        <BaseButton label={vehicle ? "Đổi xe" : "Quản lý xe"} icon="swap-horizontal" secondary onPress={() => router.push(VEHICLES_ROUTE)} />
      </DriverCard>
      <DriverCard>
        <ThemedText type="subtitle">Tìm theo khu vực</ThemedText>
        <BaseInput label={DRIVER_COPY.stationSearch} placeholder={DRIVER_COPY.stationSearch} icon="location-outline" hideLabel
          value={keyword} onChangeText={setKeyword} maxLength={200} returnKeyType="search" onSubmitEditing={search} />
      </DriverCard>
      <BaseButton label={DRIVER_COPY.findStation} icon="flash" onPress={search} />
      <BaseButton label="Bản đồ trạm sạc" icon="map-outline" secondary onPress={() => router.push('/station-map')} />
    </DriverScreen>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: sizing.touch, height: sizing.touch, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
});
