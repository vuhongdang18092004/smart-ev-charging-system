import AsyncStorage from '@react-native-async-storage/async-storage';
import { initialTripDraft, tripDraftSchema, type TripDraft } from '../schemas/tripDraftSchema';

const storageKey = (driverId: string) => `chargeops:trip-draft:v1:${driverId}`;
const writes = new Map<string, Promise<void>>();

export async function readTripDraft(driverId: string): Promise<TripDraft> {
  const key = storageKey(driverId);
  await writes.get(key)?.catch(() => undefined);
  const saved = await AsyncStorage.getItem(key);
  if (!saved) return initialTripDraft;
  try {
    const result = tripDraftSchema.safeParse(JSON.parse(saved));
    return result.success ? result.data : initialTripDraft;
  } catch {
    return initialTripDraft;
  }
}

export function saveTripDraft(driverId: string, draft: TripDraft) {
  const key = storageKey(driverId);
  const payload = JSON.stringify(draft);
  const previous = writes.get(key) ?? Promise.resolve();
  const pending = previous.catch(() => undefined).then(() => AsyncStorage.setItem(key, payload));
  writes.set(key, pending);
  return pending.finally(() => {
    if (writes.get(key) === pending) writes.delete(key);
  });
}
