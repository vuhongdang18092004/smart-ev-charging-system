import Slider from '@react-native-community/slider';
import { StyleSheet, Switch, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { spacing } from '@/src/constants/theme';
import { SEARCH_RADII_KM, TRIP_COPY } from '../constants/tripCopy';
import { emptyTripPoint, type TripDraft } from '../schemas/tripDraftSchema';
import { TripPointField } from './TripPointField';

export function TripSetupForm({ draft, onChange }: { draft: TripDraft; onChange: (patch: Partial<TripDraft>) => void }) {
  const colors = Colors[useColorScheme()];
  return (
    <DriverCard>
      <ThemedText type="subtitle">{TRIP_COPY.title}</ThemedText>
      <TripPointField label={TRIP_COPY.origin} point={draft.origin} allowGps onChange={(origin) => onChange({ origin })} />
      <View style={styles.row}>
        <ThemedText type="defaultSemiBold">{TRIP_COPY.useDestination}</ThemedText>
        <Switch value={draft.destination !== null} accessibilityLabel={TRIP_COPY.useDestination}
          trackColor={{ false: colors.outline, true: colors.tint }}
          onValueChange={(enabled) => onChange({ destination: enabled ? emptyTripPoint : null })} />
      </View>
      {draft.destination && <TripPointField label={TRIP_COPY.destination} point={draft.destination}
        onChange={(destination) => onChange({ destination })} />}
      <BatterySlider label={TRIP_COPY.initialSoc} value={draft.initialSoc} max={100}
        onChange={(initialSoc) => onChange({ initialSoc })} />
      <BatterySlider label={TRIP_COPY.targetSoc} value={draft.targetSoc} max={100}
        onChange={(targetSoc) => onChange({ targetSoc })} />
      <BatterySlider label={TRIP_COPY.reserveSoc} value={draft.reserveSoc} max={50}
        onChange={(reserveSoc) => onChange({ reserveSoc })} />
      <ThemedText type="defaultSemiBold">{TRIP_COPY.searchRadius}</ThemedText>
      <ThemedText>{TRIP_COPY.searchRadiusHelp}</ThemedText>
      <View style={styles.choices}>
        {SEARCH_RADII_KM.map((searchRadiusKm) => <ChoiceChip key={searchRadiusKm}
          label={TRIP_COPY.radiusOption(searchRadiusKm)} selected={draft.searchRadiusKm === searchRadiusKm}
          onPress={() => onChange({ searchRadiusKm })} />)}
      </View>
    </DriverCard>
  );
}

function BatterySlider({ label, value, max, onChange }: {
  label: string; value: number; max: number; onChange: (value: number) => void;
}) {
  const colors = Colors[useColorScheme()];
  return (
    <View>
      <View style={styles.row}>
        <ThemedText>{label}</ThemedText>
        <ThemedText type="defaultSemiBold">{value}%</ThemedText>
      </View>
      <Slider accessibilityLabel={label} accessibilityValue={{ min: 0, max, now: value, text: `${value}%` }}
        minimumValue={0} maximumValue={max} step={1} value={value} onValueChange={onChange}
        minimumTrackTintColor={colors.tint} maximumTrackTintColor={colors.outline} thumbTintColor={colors.tint} />
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
