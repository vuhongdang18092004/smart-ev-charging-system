import { useQuery, type QueryKey } from '@tanstack/react-query';

export function useApiResource<T>(key: QueryKey, load: (signal: AbortSignal) => Promise<T>) {
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => load(signal) });
  const resource = query.isError
    ? { status: 'error' as const }
    : query.isPending ? { status: 'loading' as const } : { status: 'ready' as const, data: query.data };
  return { resource, refreshing: query.isFetching, retry: () => { void query.refetch(); } };
}
