import { SectionHeader } from '@/src/components/base/SectionHeader';
import { IconButton } from '@/src/components/base/IconButton';
import { useCallback, useMemo, useState } from 'react';
import { ThemedText } from '@/components/themed-text';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { DriverScreen } from '@/src/components/layout/DriverScreen';
import { StationResult } from '@/src/features/stations/components/StationResult';
import { stationService } from '@/src/features/stations/services/stationService';
import { useApiResource } from '@/src/hooks/useApiResource';
import { ApiError } from '@/src/lib/api/apiError';
import { useAuth } from '@/src/providers/AuthProvider';
import { BaseButton } from '@/src/components/base/BaseButton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { axiosClient } from '@/src/lib/api/axiosClient';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { readFavorites } from '../services/favoriteStorage';
import { useFavorites } from '../hooks/useFavorites';
import { ContextHelp } from '@/src/features/help/HelpScreens';

export function FavoritesScreen() {
  const { state } = useAuth();
  return state.status === 'authenticated' ? <Favorites key={state.user.id} userId={state.user.id} /> : null;
}

function Favorites({ userId }: { userId: string }) {
  const { ids, busy, pendingId, error, toggle, retry } = useFavorites(userId);
  const client=useQueryClient();
  const importKey=['favorites-legacy',userId];
  const marker='chargeops.favorites.imported.'+userId;
  const legacy=useQuery({queryKey:importKey,queryFn:async()=>
    await AsyncStorage.getItem(marker) ? [] : readFavorites(userId)});
  const restoreLegacy=useMutation({mutationFn:async()=>{
    for(const id of legacy.data??[]) await axiosClient.put('/v1/favorites/'+id);
    await AsyncStorage.setItem(marker,'1');
  },onSuccess:()=>{
    void client.invalidateQueries({queryKey:importKey});
    void client.invalidateQueries({queryKey:['favorites',userId]});
  }});
  return (
    <DriverScreen description="Danh sách đồng bộ theo tài khoản." insetTop={false}>
      <ContextHelp category="favorite-stations" />
      {!!legacy.data?.length && <BaseButton secondary label="Nhập danh sách cũ từ thiết bị"
        disabled={restoreLegacy.isPending} onPress={()=>restoreLegacy.mutate()} />}
      {restoreLegacy.isError && <ThemedText accessibilityRole="alert">Chưa nhập được toàn bộ danh sách cũ. Bạn có thể thử lại.</ThemedText>}
      {!!error && ids && <DriverResults status="error" message={error} />}
      {ids ? <FavoriteStations ids={ids} busy={busy} pendingId={pendingId} remove={toggle} />
        : <DriverResults status={error ? 'error' : 'loading'} message={error || undefined} retry={retry} />}
    </DriverScreen>
  );
}

function FavoriteStations({ ids, remove, busy, pendingId }: { ids: string[]; busy: boolean; pendingId?: string; remove: (id: string) => void }) {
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
  if (!ids.length) return <DriverEmpty icon="heart-outline" title="Chưa lưu trạm nào" description="Nhấn trái tim trong chi tiết trạm để lưu tại đây." />;
  if (resource.status !== 'ready') return <DriverResults status={resource.status} retry={retry} />;
  const stations = resource.data.filter(({ station }) => !search ||
    [station?.name, station?.address].some((value) => value?.toLocaleLowerCase('vi-VN').includes(search)));
  return <>
    <SectionHeader title={`${ids.length} trạm đã lưu`} icon="heart" />
    <BaseInput label="Tìm trạm đã lưu" placeholder="Tìm theo tên hoặc địa chỉ" icon="search-outline"
      density="compact" trailingAction={keyword ? <IconButton icon="close" accessibilityLabel="Xóa từ khóa" onPress={() => setKeyword('')} /> : null}
      value={keyword} onChangeText={setKeyword} hideLabel />
    {!stations.length && <DriverEmpty icon="search-outline" message="Không tìm thấy trạm đã lưu phù hợp." />}
    {stations.map(({ station, id }) => station ? <StationResult key={id} station={station}
      busy={busy} loading={pendingId === id} onRemove={() => remove(id)} />
      : <DriverEmpty key={id} icon="alert-circle-outline" message="Trạm không còn khả dụng."
        action={<BaseButton label="Bỏ lưu" icon="heart-dislike-outline" variant="destructiveSoft"
          disabled={busy} loading={pendingId === id} onPress={() => remove(id)} />} />)}
  </>;
}
