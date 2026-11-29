import { secureStorage } from '@/src/lib/storage/secureStorage';
import { stationIdPattern } from '@/src/features/stations/utils/stationId';

const maximumFavorites = 40;
const key = (userId: string) => `chargeops.favorites.v1.${userId}`;
const pending = new Map<string, Promise<string[]>>();

export async function readFavorites(userId: string): Promise<string[]> {
  const queued = pending.get(userId);
  if (queued) return queued.catch(() => readStoredFavorites(userId));
  return readStoredFavorites(userId);
}

async function readStoredFavorites(userId: string): Promise<string[]> {
  const stored = await secureStorage.get(key(userId));
  const ids: unknown = stored ? JSON.parse(stored) : [];
  if (!Array.isArray(ids) || !ids.every((id: unknown) => typeof id === 'string' && stationIdPattern.test(id))) {
    throw new Error('Dữ liệu yêu thích không hợp lệ.');
  }
  return ids;
}

export async function toggleFavorite(userId: string, stationId: string): Promise<string[]> {
  const next = readFavorites(userId).then(async (ids) => {
    if (!ids.includes(stationId) && ids.length >= maximumFavorites) {
      throw new Error('Bạn đã lưu tối đa 40 trạm trên thiết bị này.');
    }
    const updated = ids.includes(stationId) ? ids.filter((id) => id !== stationId) : [...ids, stationId];
    await secureStorage.set(key(userId), JSON.stringify(updated));
    return updated;
  });
  pending.set(userId, next);
  try {
    return await next;
  } finally {
    if (pending.get(userId) === next) pending.delete(userId);
  }
}
