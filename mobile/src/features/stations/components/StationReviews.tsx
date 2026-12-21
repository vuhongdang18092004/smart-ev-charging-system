import { SectionHeader } from '@/src/components/base/SectionHeader';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { PreviewImage } from '@/src/components/base/PreviewImage';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { radius, spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { FEEDBACK_COPY } from '../constants/feedbackCopy';
import { stationReviewsKey, useStationReviewStatus } from '../hooks/useStationReviewStatus';
import { stationFeedbackService } from '../services/stationFeedbackService';
import { openStationLink } from '../utils/stationLocation';

const reviewDate = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' });

export function StationReviews({ stationId, userId, onWriteReview }: {
  stationId: string;
  userId: string;
  onWriteReview: () => void;
}) {
  const [page, setPage] = useState(0);
  const load = useCallback((signal: AbortSignal) => stationFeedbackService.listReviews(stationId, page, signal), [stationId, page]);
  const { resource, retry } = useApiResource([...stationReviewsKey(stationId), page], load);
  const status = useStationReviewStatus(stationId, userId);

  return (
    <>
      <SectionHeader title={FEEDBACK_COPY.reviews} icon="chatbubbles-outline" />
      {status.isError && <DriverResults status="error" retry={() => void status.refetch()} />}
      {!status.isFetching && status.isSuccess && (status.data
        ? <ThemedText>{FEEDBACK_COPY.duplicate}</ThemedText>
        : <BaseButton label={FEEDBACK_COPY.rateStation} icon="star-outline" variant="soft" onPress={onWriteReview} />)}
      {resource.status !== 'ready' ? <DriverResults status={resource.status} retry={retry} /> : <>
        {resource.data.content.length === 0 && <ThemedText>{FEEDBACK_COPY.emptyReviews}</ThemedText>}
        {resource.data.content.map((review) => {
          const images = review.media.filter((item) => item.media_type === 'image');
          const gallery = images.map((item, index) => ({ uri: item.url, label: FEEDBACK_COPY.photoPreview(index) }));
          return (
            <DriverCard density="compact" variant="flat" key={review.id}>
              <ThemedText type="cardTitle">
                {review.driver_id === userId ? FEEDBACK_COPY.yourReview : FEEDBACK_COPY.driverReview}
              </ThemedText>
              <StatusBadge compact tone="warning" icon="star" label={FEEDBACK_COPY.ratingLabel(review.rating)} />
              <ThemedText type="caption">{reviewDate.format(new Date(review.created_at))}</ThemedText>
              {!!review.comment && <ThemedText>{review.comment}</ThemedText>}
              {review.media.length > 0 && <ScrollView horizontal contentContainerStyle={styles.media}>
                {images.map((item, index) => <PreviewImage key={item.id} {...gallery[index]} style={styles.image}
                  gallery={gallery} index={index} />)}
                {review.media.filter((item) => item.media_type === 'video').map((item) =>
                  <BaseButton key={item.id} label={FEEDBACK_COPY.viewVideo} secondary onPress={() => openStationLink(item.url)} />)}
              </ScrollView>}
            </DriverCard>
          );
        })}
        <DriverPagination page={page} totalPages={resource.data.total_pages} onChange={setPage} />
      </>}
    </>
  );
}

const styles = StyleSheet.create({
  media: { gap: spacing.sm },
  image: { width: 160, height: 110, borderRadius: radius.card },
});
