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
  const [page,setPage]=useState(0);
  const trips=useQuery({queryKey:['saved-trips',page],queryFn:async({signal})=>
    (await axiosClient.get<ApiSuccess<SavedTrip[]>>('/v1/saved-trips',{signal,params:{page,size:pageSize}})).data.data});
  return <DriverScreen title="Hành trình đã lưu" insetTop={false}>
    {trips.isPending && <DriverResults status="loading" retry={() => void trips.refetch()} />}
    {trips.isError && <DriverResults status="error" retry={() => void trips.refetch()} />}
    {trips.data?.length===0 && <DriverEmpty icon="navigate-outline" message="Không có hành trình ở trang này." />}
    {trips.data?.map(trip=><DriverCard key={trip.id}>
      <ThemedText type="defaultSemiBold">{trip.origin || 'Điểm đi'} → {trip.destination || 'Điểm đến'}</ThemedText>
      <ThemedText>{new Date(trip.created_at).toLocaleString('vi-VN')}</ThemedText>
    </DriverCard>)}
    {page>0 && <BaseButton secondary label="Trang trước" onPress={()=>setPage(page-1)} />}
    {trips.data?.length===pageSize && <BaseButton secondary label="Trang sau" onPress={()=>setPage(page+1)} />}
  </DriverScreen>;
}
