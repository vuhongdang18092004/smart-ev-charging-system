import Ionicons from '@expo/vector-icons/Ionicons';
import Slider from '@react-native-community/slider';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { SectionHeader } from '@/src/components/base/SectionHeader';
import { Colors, Tones } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { radius, spacing, sizing } from '@/src/constants/theme';
import { SEARCH_RADII_KM, TRIP_COPY } from '../constants/tripCopy';
import { emptyTripPoint, type TripDraft } from '../schemas/tripDraftSchema';
import { TripPointField } from './TripPointField';

export function TripSetupForm({ draft, onChange }: { draft: TripDraft; onChange: (patch: Partial<TripDraft>) => void }) {
  const colors = Colors[useColorScheme()];
  const [showRadiusNotice, setShowRadiusNotice] = useState(false);
  return (
    <>
      <DriverCard>
        <SectionHeader title="Lộ trình" icon="map-outline" />
        <TripPointField label={TRIP_COPY.origin} point={draft.origin} allowGps onChange={(origin) => onChange({ origin })} />
        <View style={styles.row}>
          <ThemedText type="label" style={{ flexShrink: 1 }}>{TRIP_COPY.useDestination}</ThemedText>
          <Switch value={draft.destination !== null} accessibilityLabel={TRIP_COPY.useDestination}
            trackColor={{ false: colors.outline, true: colors.tint }}
            onValueChange={(enabled) => onChange({ destination: enabled ? emptyTripPoint : null })} />
        </View>
        {draft.destination && <TripPointField label={TRIP_COPY.destination} point={draft.destination}
          onChange={(destination) => onChange({ destination })} />}
      </DriverCard>
      <DriverCard>
        <SectionHeader title="Năng lượng" icon="flash-outline" />
        <BatterySlider tone="energy" label={TRIP_COPY.initialSoc} value={draft.initialSoc} max={100}
          onChange={(initialSoc) => onChange({ initialSoc })} />
        <BatterySlider tone="batteryTarget" label={TRIP_COPY.targetSoc} value={draft.targetSoc} max={100}
          onChange={(targetSoc) => onChange({ targetSoc })} />
        <BatterySlider tone="batteryReserve" label={TRIP_COPY.reserveSoc} value={draft.reserveSoc} max={50}
          onChange={(reserveSoc) => onChange({ reserveSoc })} />
      </DriverCard>
      <DriverCard>
        <SectionHeader title={TRIP_COPY.searchRadius} icon="radio-outline" action={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Thông tin về ${TRIP_COPY.searchRadius.toLowerCase()}`}
            accessibilityState={{ expanded: showRadiusNotice }}
            onPress={() => setShowRadiusNotice((visible) => !visible)}
            style={styles.infoButton}
          >
            <Ionicons name="information-circle-outline" size={18} color={colors.tint} />
          </Pressable>
        } />
        <ThemedText type="body" style={{ color: colors.textSecondary }}>{TRIP_COPY.searchRadiusHelp}</ThemedText>
        {showRadiusNotice && <ThemedText accessibilityLiveRegion="polite">{TRIP_COPY.searchRadiusNotice}</ThemedText>}
        <View style={styles.choices}>
          {SEARCH_RADII_KM.map((searchRadiusKm) => <ChoiceChip key={searchRadiusKm}
            label={TRIP_COPY.radiusOption(searchRadiusKm)} selected={draft.searchRadiusKm === searchRadiusKm}
            onPress={() => onChange({ searchRadiusKm })} />)}
        </View>
      </DriverCard>
    </>
  );
}

function BatterySlider({ tone, label, value, max, onChange }: {
  tone: 'energy' | 'batteryReserve' | 'batteryTarget';
  label: string; value: number; max: number; onChange: (value: number) => void;
}) {
  const mode = useColorScheme();
  const pair = Tones[mode][tone];
  const current = tone === 'energy';
  return (
    <View style={[styles.sliderBox, { backgroundColor: pair.background }]}>
      <View style={styles.row}>
        <Ionicons name={current ? 'battery-half-outline' : tone === 'batteryTarget' ? 'flash-outline' : 'shield-outline'}
          size={sizing.icon} color={pair.foreground} />
        <View style={{ flexGrow: 1, flexBasis: 100 }}>
          <ThemedText type="label" style={{ color: pair.foreground }}>{label}</ThemedText>
          {current && <ThemedText type="caption" style={{ color: pair.foreground }}>Bạn tự nhập</ThemedText>}
        </View>
        <ThemedText type={current ? 'metricLarge' : 'metric'} style={{ color: pair.foreground }}>{value}%</ThemedText>
      </View>
      <Slider style={{ height: sizing.touch }} accessibilityLabel={label} accessibilityValue={{ min: 0, max, now: value, text: `${value}%` }}
        minimumValue={0} maximumValue={max} step={1} value={value} onValueChange={onChange}
        minimumTrackTintColor={pair.foreground} maximumTrackTintColor={Colors[mode].borderStrong} thumbTintColor={pair.foreground} />
    </View>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  infoButton: { width: sizing.touch, height: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sliderBox: { borderRadius: radius.control, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.xs },
});
