import { useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiSuccess } from '@/src/types/api';

export function useFavorites(userId: string) {
  const active = useRef(false);
  const client=useQueryClient();
  const queryKey=['favorites',userId];
  const query=useQuery({
    queryKey, staleTime: 0,
    queryFn: async ({ signal }) => {
      const ids: string[]=[];
      for(let page=0;;page++) {
        const { data }=await axiosClient.get<ApiSuccess<{ id:string }[]>>('/v1/favorites',{signal,params:{page,size:40}});
        ids.push(...data.data.map(item=>item.id));
        if(data.data.length<40) return ids;
      }
    },
  });
  const mutation=useMutation({ mutationFn: async (id: string) => {
    if(query.data?.includes(id)) await axiosClient.delete('/v1/favorites/'+id);
    else await axiosClient.put('/v1/favorites/'+id);
  }, onSuccess: () => client.invalidateQueries({queryKey}) });
  async function toggle(id: string) {
    // Block a second press before React has rendered the pending state.
    if (active.current || mutation.isPending) return;
    active.current = true;
    try { await mutation.mutateAsync(id); }
    catch { /* The mutation error is exposed below. */ }
    finally { active.current = false; }
  }

  return {
    ids: query.data,
    busy: mutation.isPending,
    pendingId: mutation.isPending ? mutation.variables : undefined,
    error: query.isError ? 'Không tải được danh sách yêu thích.'
      : mutation.isError ? 'Không lưu được trạm yêu thích.' : '',
    toggle,
    retry: () => void query.refetch(),
  };
}
