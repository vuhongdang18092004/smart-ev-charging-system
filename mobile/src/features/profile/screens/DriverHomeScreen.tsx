import { useRouter } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { QuickThemeToggle } from '@/src/components/base/ThemeSwitcher';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { AUTH_COPY } from '@/src/constants/authCopy';
import { VehicleCard } from '@/src/features/vehicles/components/VehicleCard';
import { VEHICLE_COPY, VEHICLES_ROUTE } from '@/src/features/vehicles/constants';

import { useDriverVehicles } from '@/src/features/vehicles/hooks/useVehicles';
import { TripSetupForm } from '@/src/features/trips/components/TripSetupForm';
import { TripRecommendations } from '@/src/features/trips/components/TripRecommendations';
import { TRIP_COPY } from '@/src/features/trips/constants/tripCopy';
import { useTripDraft, useTripDraftAutosave } from '@/src/features/trips/hooks/useTripDraft';
import { useVehicleStore } from '@/src/store/vehicleStore';
import { useAuth } from '@/src/providers/AuthProvider';
import { ContextHelp } from '@/src/features/help/HelpScreens';

export function DriverHomeScreen() {
  const { state } = useAuth();
  return state.status === 'authenticated'
    ? <DriverHome key={state.user.id} driverId={state.user.id} name={state.user.name} />
    : null;
}

function DriverHome({ driverId, name }: { driverId: string; name: string }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const { data: vehicles, isSuccess: vehiclesLoaded, isPending, isError, refetch } = useDriverVehicles();
  const selection = useVehicleStore((value) => value.selection);
  const select = useVehicleStore((value) => value.select);
  const { state: trip, change, retry } = useTripDraft(driverId);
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

  return (
    <DriverScreen
      fixedHeader
      tabScreen
      title={AUTH_COPY.greeting(name)}
      description="Tìm kiếm & gợi ý trạm sạc thông minh"
      headerRight={<QuickThemeToggle />}
    >
      {isError && <DriverResults status="error" message={VEHICLE_COPY.error} retry={() => void refetch()} />}
      {isPending && !vehicles && <DriverResults status="loading" message={VEHICLE_COPY.loading} />}
      {vehicle ? <VehicleCard mode="hero" vehicle={vehicle} onSwitch={() => router.push(VEHICLES_ROUTE)} />
        : vehicles && <DriverEmpty icon="car-sport-outline"
          title={vehicles.length ? 'Chưa chọn xe' : VEHICLE_COPY.empty}
          action={<BaseButton variant="soft" size="sm" icon={vehicles.length ? 'swap-horizontal' : 'add'}
            label={vehicles.length ? 'Chọn xe' : VEHICLE_COPY.add} onPress={() => router.push(VEHICLES_ROUTE)} />} />}

      <ContextHelp category="trip-planning" />
      {trip.status === 'ready'
        ? <TripSetupForm draft={trip.draft} onChange={change} />
        : <DriverResults status={trip.status} retry={retry} />}
      {persistedDraft && <TripRecommendations draft={persistedDraft} />}
      {saveFailed && <DriverCard>
        <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{TRIP_COPY.saveFailed}</ThemedText>
        <BaseButton label={TRIP_COPY.retrySave} secondary onPress={retrySave} />
      </DriverCard>}
    </DriverScreen>
  );
}
