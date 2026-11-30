import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { VEHICLE_COPY, VEHICLES_ROUTE } from '@/src/features/vehicles/constants';

import { useDriverVehicles } from '@/src/features/vehicles/hooks/useVehicles';
import { TripSetupForm } from '@/src/features/trips/components/TripSetupForm';
import { TripRecommendations } from '@/src/features/trips/components/TripRecommendations';
import { TRIP_COPY } from '@/src/features/trips/constants/tripCopy';
import { useTripDraft, useTripDraftAutosave } from '@/src/features/trips/hooks/useTripDraft';
import { useVehicleStore } from '@/src/store/vehicleStore';
import { useAuth } from '@/src/providers/AuthProvider';

export function DriverHomeScreen() {
  const { state } = useAuth();
  return state.status === 'authenticated'
    ? <DriverHome key={state.user.id} driverId={state.user.id} name={state.user.name} />
    : null;
}

function DriverHome({ driverId, name }: { driverId: string; name: string }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const { data: vehicles, isSuccess: vehiclesLoaded } = useDriverVehicles();
  const selection = useVehicleStore((value) => value.selection);
  const select = useVehicleStore((value) => value.select);
  const { state: trip, change, retry } = useTripDraft(driverId);
  const [keyword, setKeyword] = useState('');
  const draft = trip.status === 'ready' ? trip.draft : undefined;
  const storedSelection = selection?.driverId === driverId ? selection.vehicleId : undefined;
  const vehicleId = storedSelection ?? draft?.vehicleId ?? null;
  const vehicle = vehicles?.find((item) => item.id === vehicleId);
  const confirmedVehicleId = vehiclesLoaded ? vehicle?.id ?? null : vehicleId;
  const persistedDraft = useMemo(() => draft && { ...draft, vehicleId: confirmedVehicleId }, [draft, confirmedVehicleId]);
  const { saveFailed, retrySave } = useTripDraftAutosave(driverId, persistedDraft);

  useEffect(() => {
    if (!storedSelection && vehicle) select(driverId, vehicle.id);
  }, [driverId, select, storedSelection, vehicle]);
  function search() {
    router.push({ pathname: '/stations', params: { q: keyword.trim() } });
  }

  return (
    <DriverScreen title={AUTH_COPY.greeting(name)} description="Tìm trạm sạc thông minh">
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
      {trip.status === 'ready'
        ? <TripSetupForm draft={trip.draft} onChange={change} />
        : <DriverResults status={trip.status} retry={retry} />}
      {persistedDraft && <TripRecommendations draft={persistedDraft} />}
      {saveFailed && <DriverCard>
        <ThemedText accessibilityRole="alert">{TRIP_COPY.saveFailed}</ThemedText>
        <BaseButton label={TRIP_COPY.retrySave} secondary onPress={retrySave} />
      </DriverCard>}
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
