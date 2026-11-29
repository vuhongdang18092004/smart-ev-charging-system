import { useCallback, useMemo, useState } from 'react';
import { ThemedText } from '@/components/themed-text';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverScreen } from '@/src/components/layout/DriverScreen';
import { StationCard } from '@/src/features/stations/components/StationCard';
import { stationService } from '@/src/features/stations/services/stationService';
import { useApiResource } from '@/src/hooks/useApiResource';
import { ApiError } from '@/src/lib/api/apiError';
import { useAuth } from '@/src/providers/AuthProvider';
import { useFavorites } from '../hooks/useFavorites';

export function FavoritesScreen() {
  const { state } = useAuth();
  return state.status === 'authenticated' ? <Favorites key={state.user.id} userId={state.user.id} /> : null;
}

function Favorites({ userId }: { userId: string }) {
  const { ids, busy, error, toggle, retry } = useFavorites(userId);
  return (
    <DriverScreen title="Trạm sạc yêu thích" description="Danh sách lưu trên thiết bị này." insetTop={false}>
      {error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {ids ? <FavoriteStations ids={ids} remove={busy ? undefined : (id) => void toggle(id)} />
        : <DriverResults status={error ? 'error' : 'loading'} retry={retry} />}
    </DriverScreen>
  );
}

function FavoriteStations({ ids, remove }: { ids: string[]; remove?: (id: string) => void }) {
  const [keyword, setKeyword] = useState('');
  const load = useCallback(async (signal: AbortSignal) => {
    return Promise.all(ids.map(async (id) => {
      try {
        return { id, station: (await stationService.detail(id, signal)).station };
      } catch (failure) {
        if (failure instanceof ApiError && failure.status === 404) return { id, station: null };
        throw failure;
      }
    }));
  }, [ids]);
  const { resource, retry } = useApiResource(['favorite-stations', ids], load);
  const search = useMemo(() => keyword.trim().toLocaleLowerCase('vi-VN'), [keyword]);
  if (!ids.length) return <ThemedText>Chưa lưu trạm nào.</ThemedText>;
  if (resource.status !== 'ready') return <DriverResults status={resource.status} retry={retry} />;
  const stations = resource.data.filter(({ station }) => !search ||
    [station?.name, station?.address].some((value) => value?.toLocaleLowerCase('vi-VN').includes(search)));
  return <>
    <ThemedText type="defaultSemiBold">{ids.length} trạm đã lưu</ThemedText>
    <BaseInput label="Tìm trạm đã lưu" placeholder="Tìm theo tên hoặc địa chỉ" icon="search-outline"
      value={keyword} onChangeText={setKeyword} hideLabel />
    {!stations.length && <ThemedText>Không tìm thấy trạm đã lưu phù hợp.</ThemedText>}
    {stations.map(({ station, id }) => station ? <StationCard key={id} station={station}
      onRemove={remove ? () => remove(id) : undefined} /> : <ThemedText key={id} onPress={remove ? () => remove(id) : undefined}>
        Trạm không còn khả dụng. {remove ? 'Chạm để bỏ lưu.' : ''}
      </ThemedText>)}
  </>;
}
