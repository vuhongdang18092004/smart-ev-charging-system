import { useQuery } from '@tanstack/react-query';
import { stationFeedbackService } from '../services/stationFeedbackService';

export const reviewStatusKey = (stationId: string, userId: string) => ['station-review-status', stationId, userId];
export const stationReviewsKey = (stationId: string) => ['station-reviews', stationId];

export function useStationReviewStatus(stationId: string, userId: string, enabled = true) {
  return useQuery({
    queryKey: reviewStatusKey(stationId, userId),
    queryFn: ({ signal }) => stationFeedbackService.reviewStatus(stationId, signal),
    enabled,
  });
}
