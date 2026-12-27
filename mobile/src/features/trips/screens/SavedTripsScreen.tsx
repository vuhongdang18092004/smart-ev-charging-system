import { StatusBadge } from '@/src/components/base/StatusBadge';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { spacing } from '@/src/constants/theme';
import { useState } from 'react';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard,DriverScreen } from '@/src/components/layout/DriverScreen';
import { ThemedText } from '@/components/themed-text';
import { axiosClient } from '@/src/lib/api/axiosClient';
import { useQuery } from '@tanstack/react-query';
import type { ApiSuccess } from '@/src/types/api';

type SavedTrip={id:string;origin:string;destination:string;created_at:string};
const pageSize=20;
export function SavedTripsScreen() {
  const colors = Colors[useColorScheme()];
  const [page,setPage]=useState(0);
  const trips=useQuery({queryKey:['saved-trips',page],queryFn:async({signal})=>
    (await axiosClient.get<ApiSuccess<SavedTrip[]>>('/v1/saved-trips',{signal,params:{page,size:pageSize}})).data.data});
  return <DriverScreen insetTop={false}>
    {trips.isPending && <DriverResults status="loading" retry={() => void trips.refetch()} />}
    {trips.isError && <DriverResults status="error" retry={() => void trips.refetch()} />}
    {trips.data?.length===0 && <DriverEmpty icon="navigate-outline" message="Không có hành trình ở trang này." />}
    {trips.data?.map(trip=><Pressable key={trip.id} accessibilityRole="button"
      onPress={() => router.push({ pathname: '/saved-trips/[id]', params: { id: trip.id } })}>
      <DriverCard variant="outlined">
      <StatusBadge icon="calendar-outline" tone="ai" label={new Date(trip.created_at).toLocaleString('vi-VN')} />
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
