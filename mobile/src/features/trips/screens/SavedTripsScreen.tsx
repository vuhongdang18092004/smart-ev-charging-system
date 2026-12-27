import { StatusBadge } from '@/src/components/base/StatusBadge';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { spacing } from '@/src/constants/theme';
import { useRef, useState } from 'react';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard,DriverScreen } from '@/src/components/layout/DriverScreen';
import { ThemedText } from '@/components/themed-text';
import { axiosClient } from '@/src/lib/api/axiosClient';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApiSuccess } from '@/src/types/api';
import { deleteSavedTrip, savedTripDeleteDialog, withoutSavedTrip } from '../utils/savedTripDeletion';
import { ContextHelp } from '@/src/features/help/HelpScreens';

type SavedTrip={id:string;origin:string;destination:string;created_at:string};
const pageSize=20;
export function SavedTripsScreen() {
  const colors = Colors[useColorScheme()];
  const [page,setPage]=useState(0);
  const cache = useQueryClient();
  const deleting = useRef<string | null>(null);
  const confirming = useRef(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const trips=useQuery({queryKey:['saved-trips',page],queryFn:async({signal})=>
    (await axiosClient.get<ApiSuccess<SavedTrip[]>>('/v1/saved-trips',{signal,params:{page,size:pageSize}})).data.data});

  async function deleteTrip(id: string) {
    if (deleting.current) return;
    deleting.current = id;
    setDeletingId(id);
    try {
      await deleteSavedTrip(() => axiosClient.delete('/v1/saved-trips/' + encodeURIComponent(id)), async () => {
        await cache.cancelQueries({ queryKey: ['saved-trips'] });
        const lastOnPage = trips.data?.length === 1 && trips.data[0].id === id;
        cache.setQueriesData<SavedTrip[]>({ queryKey: ['saved-trips'] }, old => withoutSavedTrip(old, id));
        cache.removeQueries({ queryKey: ['saved-trip-detail', id], exact: true });
        if (lastOnPage && page > 0) setPage(page - 1);
        void cache.invalidateQueries({ queryKey: ['saved-trips'] });
      });
    } catch {
      Alert.alert('Không thể xóa hành trình', 'Vui lòng kiểm tra kết nối và thử lại.');
    } finally {
      deleting.current = null;
      setDeletingId(null);
    }
  }

  function confirmDelete(id: string) {
    if (deleting.current || confirming.current) return;
    confirming.current = true;
    const dialog = savedTripDeleteDialog(
      () => { confirming.current = false; void deleteTrip(id); },
      () => { confirming.current = false; },
    );
    Alert.alert(dialog.title, dialog.message, dialog.buttons,
      { cancelable: true, onDismiss: () => { confirming.current = false; } });
  }
  return <DriverScreen insetTop={false}>
    <ContextHelp category="saved-trips" />
    {trips.isPending && <DriverResults status="loading" retry={() => void trips.refetch()} />}
    {trips.isError && <DriverResults status="error" retry={() => void trips.refetch()} />}
    {trips.data?.length===0 && <DriverEmpty icon="navigate-outline" message="Không có hành trình ở trang này." />}
    {trips.data?.map(trip=><Pressable key={trip.id} accessibilityRole="button"
      onPress={() => router.push({ pathname: '/saved-trips/[id]', params: { id: trip.id } })}>
      <DriverCard variant="outlined">
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <StatusBadge icon="calendar-outline" tone="ai" label={new Date(trip.created_at).toLocaleString('vi-VN')} />
        <Pressable accessibilityRole="button" accessibilityLabel="Xóa hành trình đã lưu"
          disabled={!!deletingId} hitSlop={8} style={{ padding: spacing.sm }}
          onPress={event => { event.stopPropagation(); confirmDelete(trip.id); }}>
          {deletingId === trip.id ? <ActivityIndicator color={colors.danger} />
            : <Ionicons name="trash-outline" size={20} color={colors.danger} />}
        </Pressable>
      </View>
      <View style={{ borderLeftWidth: 2, borderLeftColor: colors.borderStrong, paddingLeft: spacing.md, gap: spacing.xs }}>
        <ThemedText type="label" style={{ color: colors.textSecondary }}>A · Xuất phát</ThemedText>
        <ThemedText type="cardTitle">{trip.origin || '—'}</ThemedText>
        <ThemedText type="label" style={{ color: colors.textSecondary }}>B · Điểm đến</ThemedText>
        <ThemedText type="cardTitle">{trip.destination || '—'}</ThemedText>
      </View>
    </DriverCard></Pressable>)}
    {page>0 && <BaseButton variant="outline" label="Trang trước" onPress={()=>setPage(page-1)} />}
    {trips.data?.length===pageSize && <BaseButton variant="outline" label="Trang sau" onPress={()=>setPage(page+1)} />}
  </DriverScreen>;
}
