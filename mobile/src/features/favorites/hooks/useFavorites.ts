import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { readFavorites, toggleFavorite } from '../services/favoriteStorage';

export function useFavorites(userId: string) {
  const [ids, setIds] = useState<string[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const updating = useRef(false);
  const refresh = useCallback((active: () => boolean) => {
    setError('');
    void readFavorites(userId).then(
      (updated) => { if (active()) setIds(updated); },
      () => { if (active()) setError('Không thể đọc danh sách đã lưu trên thiết bị.'); },
    );
  }, [userId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    refresh(() => active);
    return () => { active = false; };
  }, [refresh]));

  async function toggle(id: string) {
    if (updating.current || !ids) return;
    updating.current = true;
    setBusy(true);
    setError('');
    try {
      setIds(await toggleFavorite(userId, id));
    } catch (failure) {
      setError(failure instanceof Error && failure.message.startsWith('Bạn đã lưu') ? failure.message : 'Không thể lưu thay đổi.');
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }

  return { ids, busy, error, toggle, retry: () => refresh(() => true) };
}
