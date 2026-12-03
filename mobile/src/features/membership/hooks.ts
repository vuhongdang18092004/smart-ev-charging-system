import { useQuery } from '@tanstack/react-query';
import { QUERY } from './constants';
import { membershipService } from './service';

export function useMembership() {
  return useQuery({ queryKey: QUERY.membership, queryFn: ({ signal }) => membershipService.current(signal), staleTime: 15_000 });
}

export function useVipPlan() {
  return useQuery({ queryKey: QUERY.plan, queryFn: ({ signal }) => membershipService.plan(signal) });
}
