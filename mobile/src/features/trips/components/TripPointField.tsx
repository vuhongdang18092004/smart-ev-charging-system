import { useEffect, useRef, useState } from 'react';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { useCurrentPosition } from '@/src/features/maps/hooks/useCurrentPosition';
import { TRIP_COPY } from '../constants/tripCopy';
import type { TripPoint } from '../schemas/tripDraftSchema';
import { resolveTripPoint } from '../services/tripGeocoding';

export function TripPointField({ label, point, onChange, allowGps = false }: {
  label: string;
  point: TripPoint;
  onChange: (point: TripPoint) => void;
  allowGps?: boolean;
}) {
  const { locate, locationError } = useCurrentPosition();
  const [pending, setPending] = useState<'address' | 'gps'>();
  const [error, setError] = useState('');
  const [showGpsError, setShowGpsError] = useState(false);
  const active = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function resolve(mode: 'address' | 'gps') {
    if (active.current || (mode === 'address' && !point.input.trim())) return;
    active.current = true;
    setPending(mode);
    setError('');
    setShowGpsError(mode === 'gps');
    try {
      if (mode === 'gps') {
        const position = await locate();
        if (position && mounted.current) onChange({
          input: TRIP_COPY.gpsPoint,
          coordinates: { longitude: position[0], latitude: position[1] },
        });
      } else {
        const result = await resolveTripPoint(point.input);
        if (mounted.current) onChange(result);
      }
    } catch (failure) {
      if (mounted.current) setError(failure instanceof Error ? failure.message : TRIP_COPY.locationFailed);
    } finally {
      active.current = false;
      if (mounted.current) setPending(undefined);
    }
  }

  const message = error || (showGpsError ? locationError : '');
  return (
    <>
      <BaseInput label={label} placeholder={TRIP_COPY.placeholder} icon="location-outline" value={point.input}
        maxLength={200} editable={!pending} returnKeyType="search" onSubmitEditing={() => void resolve('address')}
        onChangeText={(input) => {
          setError('');
          setShowGpsError(false);
          onChange({ input, coordinates: null });
        }} />
      {!point.coordinates && <BaseButton label={pending === 'address' ? TRIP_COPY.finding : TRIP_COPY.confirmPoint}
        secondary disabled={!!pending || !point.input.trim()} onPress={() => void resolve('address')} />}
      {allowGps && <BaseButton label={pending === 'gps' ? TRIP_COPY.usingLocation : TRIP_COPY.locate}
        icon="locate-outline" secondary disabled={!!pending} onPress={() => void resolve('gps')} />}
      {point.coordinates && <ThemedText>
        {point.coordinates.latitude.toFixed(6)}, {point.coordinates.longitude.toFixed(6)}
      </ThemedText>}
      {!!message && <ThemedText accessibilityRole="alert">{message}</ThemedText>}
    </>
  );
}
