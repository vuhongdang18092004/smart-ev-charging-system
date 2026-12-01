import { syncAiBusiness } from '../utils/confirmationCache';
import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { confirmationEnvelope } from '../schemas/confirmation';
import { useRouter } from 'expo-router';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { ThemedText } from '@/components/themed-text';
import { axiosClient } from '@/src/lib/api/axiosClient';

const descriptions={
  PENDING_CONFIRMATION:'Chờ bạn xác nhận', COMPLETED:'Đã hoàn thành', FAILED:'Không thể thực hiện. Dữ liệu có thể đã thay đổi.',
  REJECTED:'Đã từ chối', CANCELLED:'Đã hủy', EXPIRED:'Yêu cầu đã hết hạn. Hãy tạo yêu cầu mới.',
};
export function AIConfirmationCard({ id }: {id:string}) {
  const client=useQueryClient();
  const router=useRouter();
  const path='/v1/ai/actions/'+id;
  const queryKey=['ai-confirmation',id];
  const query=useQuery({queryKey,staleTime:0,refetchOnMount:'always',
    queryFn:async({signal})=>confirmationEnvelope.parse((await axiosClient.get(path,{signal})).data).data,
    refetchInterval:({state})=>state.data?.status==='PENDING_CONFIRMATION' ? 3000 : false});
  const [error,setError]=useState('');
  const busy=useRef(false);
  const requestIds=useRef<Partial<Record<'confirm'|'reject'|'cancel',string>>>({});
  const mutation=useMutation({mutationFn:async(decision:'confirm'|'reject'|'cancel')=>{
    const requestId=requestIds.current[decision]??=randomUUID();
    return confirmationEnvelope.parse((await axiosClient.post(path+'/'+decision,{client_request_id:requestId})).data).data;
  }});
  async function decide(decision:'confirm'|'reject'|'cancel') {
    if(busy.current) return;
    busy.current=true;
    setError('');
    try {
      await client.cancelQueries({queryKey});
      const result=await mutation.mutateAsync(decision);
      client.setQueryData(queryKey,result);
      if(result.status==='COMPLETED') syncAiBusiness(client);
    } catch {
      setError('Chưa nhận được kết quả. Hãy kiểm tra trạng thái hoặc thử lại.');
      void query.refetch();
    } finally { busy.current=false; }
  }
  const action=query.data;
  const pending=action?.status==='PENDING_CONFIRMATION';
  const destructive=action?.operation.startsWith('DELETE') || action?.operation==='REMOVE_FAVORITE';
  const route=action?.operation.endsWith('FAVORITE') ? '/favorites'
    : action?.operation.endsWith('VEHICLE') ? '/vehicles' : '/saved-trips';
  return <DriverCard tone="subtle">
    {action ? <>
      <ThemedText type="defaultSemiBold">{action.summary}</ThemedText>
      <ThemedText accessibilityLiveRegion="polite">{mutation.isPending ? 'Đang chờ kết quả từ máy chủ…'
        : descriptions[action.status]}</ThemedText>
      {pending && <>
        <ThemedText>Hết hạn lúc {new Date(action.expires_at).toLocaleTimeString('vi-VN')}</ThemedText>
        <BaseButton label={destructive ? 'Xác nhận xóa' : 'Xác nhận'} destructive={destructive}
          disabled={mutation.isPending} onPress={()=>void decide('confirm')} />
        <BaseButton secondary label="Hủy bỏ" disabled={mutation.isPending} onPress={()=>void decide('reject')} />
      </>}
      {action.status==='COMPLETED' && <BaseButton secondary label="Mở danh sách" onPress={()=>router.push(route)} />}
    </> : <ThemedText>{query.isPending ? 'Đang kiểm tra yêu cầu…' : 'Không tải được yêu cầu xác nhận.'}</ThemedText>}
    {(error || query.isError) && <>
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      <BaseButton secondary label="Kiểm tra lại" onPress={()=>void query.refetch()} />
    </>}
  </DriverCard>;
}
