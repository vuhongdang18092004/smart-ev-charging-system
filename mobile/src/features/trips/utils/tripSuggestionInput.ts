import { tripDraftSchema, type TripDraft } from '../schemas/tripDraftSchema';
import type { SuggestionInput } from '../types/tripWorkflow';
import { TRIP_COPY } from '../constants/tripCopy';

export class SuggestionInputError extends Error {}

export function toSuggestionInput(draft: TripDraft): SuggestionInput {
  const parsed = tripDraftSchema.safeParse(draft);
  if (!parsed.success) throw new SuggestionInputError(TRIP_COPY.invalidDraft);
  const { vehicleId, origin, destination, initialSoc, targetSoc, reserveSoc, searchRadiusKm } = parsed.data;
  if (!vehicleId) throw new SuggestionInputError(TRIP_COPY.vehicleRequired);
  if (!origin.coordinates) throw new SuggestionInputError(TRIP_COPY.originRequired);
  if (destination && !destination.coordinates) throw new SuggestionInputError(TRIP_COPY.destinationRequired);
  if (targetSoc <= reserveSoc) throw new SuggestionInputError(TRIP_COPY.targetAboveReserve);
  return {
    user_vehicle_id: vehicleId,
    origin: { ...origin.coordinates, address: origin.input.trim() },
    destination: destination?.coordinates ? { ...destination.coordinates, address: destination.input.trim() } : null,
    initial_soc: initialSoc / 100,
    target_soc: targetSoc / 100,
    reserve_soc: reserveSoc / 100,
    search_radius_km: searchRadiusKm,
  };
}
