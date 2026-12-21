import { SectionHeader } from '@/src/components/base/SectionHeader';
import { useCallback, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { Alert, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { DriverResults } from '@/src/components/base/DriverResults';
import { PreviewImage } from '@/src/components/base/PreviewImage';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { ApiError } from '@/src/lib/api/apiError';
import { useAuth } from '@/src/providers/AuthProvider';
import { FEEDBACK_COPY, MAX_FEEDBACK_IMAGE_BYTES, MAX_FEEDBACK_IMAGES } from '../constants/feedbackCopy';
import { reviewStatusKey, stationReviewsKey, useStationReviewStatus } from '../hooks/useStationReviewStatus';
import { stationFeedbackService } from '../services/stationFeedbackService';
import { stationService } from '../services/stationService';
import { stationIdPattern } from '../utils/stationId';

const issueTypes = [
  { id: 'broken', label: 'Trụ sạc bị lỗi' },
  { id: 'occupied_wrong', label: 'Xe chắn chỗ sạc' },
  { id: 'closed', label: 'Trạm đóng cửa' },
  { id: 'wrong_info', label: 'Thông tin trạm không đúng' },
  { id: 'other', label: 'Sự cố khác' },
] as const;
const ratings = [1, 2, 3, 4, 5];

export function StationFeedbackScreen() {
  const { id, mode } = useLocalSearchParams<{ id?: string; mode?: string }>();
  const { state } = useAuth();
  if (typeof id !== 'string' || !stationIdPattern.test(id) || (mode !== 'review' && mode !== 'report')) {
    return <KeyboardAwareScreen><ThemedText>{DRIVER_COPY.invalidLink}</ThemedText></KeyboardAwareScreen>;
  }
  return state.status === 'authenticated'
    ? <StationFeedback key={`${state.user.id}:${id}:${mode}`} id={id} userId={state.user.id} reporting={mode === 'report'} />
    : null;
}

function StationFeedback({ id, userId, reporting }: { id: string; userId: string; reporting: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState(0);
  const [issue, setIssue] = useState<string>();
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const operation = useRef(false);
  const uploaded = useRef(new Map<string, string>());
  const load = useCallback((signal: AbortSignal) => stationService.detail(id, signal), [id]);
  const { resource, retry } = useApiResource(['station', id], load);
  const reviewStatus = useStationReviewStatus(id, userId, !reporting);
  const canReview = reviewStatus.isSuccess && !reviewStatus.isFetching && reviewStatus.data === false;

  function backToStation() {
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/stations/[id]', params: { id } });
  }

  async function selectPhotos() {
    const remaining = MAX_FEEDBACK_IMAGES - photos.length;
    if (operation.current || remaining < 1) return;
    operation.current = true;
    setError('');
    try {
      const choice = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: remaining, quality: 0.8,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
      if (choice.canceled) return;
      const candidates = new Map(photos.map((photo) => [photo.uri, photo]));
      for (const asset of choice.assets) {
        if (asset.fileSize != null && asset.fileSize > MAX_FEEDBACK_IMAGE_BYTES) {
          setError(FEEDBACK_COPY.tooLarge);
        } else {
          candidates.set(asset.uri, asset);
        }
      }
      setPhotos([...candidates.values()].slice(0, MAX_FEEDBACK_IMAGES));
    } catch {
      setError(FEEDBACK_COPY.pickerFailed);
    } finally {
      operation.current = false;
    }
  }

  async function submit() {
    if (operation.current || resource.status !== 'ready' || (reporting ? !issue : !canReview || rating < 1)) return;
    operation.current = true;
    setBusy(true);
    setError('');
    let uploading = true;
    try {
      const media = [];
      for (const [index, photo] of photos.entries()) {
        let url = uploaded.current.get(photo.uri);
        if (!url) {
          url = await stationFeedbackService.uploadImage(photo);
          uploaded.current.set(photo.uri, url);
        }
        media.push({ media_type: 'image' as const, url, sort_order: index });
      }
      uploading = false;
      if (reporting && issue) await stationFeedbackService.createReport(id, issue, note.trim(), media);
      else {
        await stationFeedbackService.createReview(id, rating, note.trim(), media);
        void queryClient.cancelQueries({ queryKey: reviewStatusKey(id, userId), exact: true });
        queryClient.setQueryData(reviewStatusKey(id, userId), true);
        void queryClient.invalidateQueries({ queryKey: stationReviewsKey(id) });
      }
      void queryClient.invalidateQueries({ queryKey: ['station', id] });
      void queryClient.invalidateQueries({ queryKey: ['stations'] });
      void queryClient.invalidateQueries({ queryKey: ['stations-map'] });
      Alert.alert(reporting ? FEEDBACK_COPY.sentReport : FEEDBACK_COPY.sentReview);
      backToStation();
    } catch (failure) {
      if (!uploading && !reporting && failure instanceof ApiError && failure.status === 409) {
        void queryClient.invalidateQueries({ queryKey: reviewStatusKey(id, userId), exact: true });
        void queryClient.invalidateQueries({ queryKey: stationReviewsKey(id) });
      }
      setError(feedbackError(failure, uploading, reporting));
    } finally {
      setBusy(false);
      operation.current = false;
    }
  }
  if (!reporting && !canReview) {
    return <KeyboardAwareScreen insetTop={false}>
      {reviewStatus.isSuccess && reviewStatus.data
        ? <ThemedText>{FEEDBACK_COPY.duplicate}</ThemedText>
        : <DriverResults status={reviewStatus.isError ? 'error' : 'loading'} retry={() => void reviewStatus.refetch()} />}
      <BaseButton label="Quay lại chi tiết trạm" variant="ghost" onPress={backToStation} />
    </KeyboardAwareScreen>;
  }

  const gallery = photos.map((photo, index) => ({ uri: photo.uri, label: FEEDBACK_COPY.photoPreview(index) }));
  return (
    <KeyboardAwareScreen insetTop={false}>
      {resource.status === 'ready' ? <DriverCard variant="hero" tone="energy">
        <SectionHeader icon="flash" title={resource.data.station.name} description={resource.data.station.address} />
      </DriverCard> : <DriverResults status={resource.status} retry={retry} />}
      <DriverCard>
        <SectionHeader title={reporting ? 'Phân loại sự cố' : 'Trải nghiệm sạc thế nào?'} icon={reporting ? 'warning-outline' : 'star-outline'} />
        <View style={styles.choices}>
          {reporting
            ? issueTypes.map(({ id, label }) => <ChoiceChip compact tone={reporting ? 'brand' : 'warning'} key={id} label={label} selected={issue === id} onPress={() => setIssue(id)} />)
            : ratings.map((value) => <ChoiceChip compact tone={reporting ? 'brand' : 'warning'} key={value} label={`${value} ★`} selected={rating === value}
              onPress={() => setRating(value)} />)}
        </View>
      </DriverCard>
      <DriverCard>
        <BaseInput label={reporting ? 'Mô tả chi tiết sự cố' : 'Nhận xét chi tiết'}
          value={note} onChangeText={setNote} multiline maxLength={500} />
        <ThemedText type="caption">{note.length}/500</ThemedText>
      </DriverCard>
      <DriverCard>
        <SectionHeader icon="images-outline" title={FEEDBACK_COPY.photos} description={FEEDBACK_COPY.photoLimit} />
        {photos.map((photo, index) => <View key={photo.uri} style={styles.photo}>
          <PreviewImage {...gallery[index]} style={styles.preview} gallery={gallery} index={index} />
          <BaseButton label={FEEDBACK_COPY.removePhoto} variant="ghost" disabled={busy}
            onPress={() => setPhotos((current) => current.filter((item) => item.uri !== photo.uri))} />
        </View>)}
        <BaseButton label={FEEDBACK_COPY.selectPhotos} icon="images-outline" variant="outline"
          disabled={busy || photos.length >= MAX_FEEDBACK_IMAGES} onPress={() => void selectPhotos()} />
      </DriverCard>
      {!!error && <DriverResults status="error" message={error} />}
      <BaseButton variant="primary" size="lg" loading={busy} label={busy ? FEEDBACK_COPY.sending : reporting ? 'Gửi báo cáo sự cố' : 'Gửi đánh giá'}
        icon="send-outline" disabled={busy || resource.status !== 'ready' || (reporting ? !issue : rating < 1)}
        onPress={() => void submit()} />
      <BaseButton label="Quay lại chi tiết trạm" variant="ghost" disabled={busy} onPress={backToStation} />
    </KeyboardAwareScreen>
  );
}
function feedbackError(error: unknown, uploading: boolean, reporting: boolean) {
  if (error instanceof ApiError) {
    if (error.status === 403) return FEEDBACK_COPY.forbidden;
    if (error.status === 413) return FEEDBACK_COPY.tooLarge;
    if (error.code === 'error.feedback-image-invalid') return FEEDBACK_COPY.unsupported;
    if (!uploading && !reporting && error.status === 409) return FEEDBACK_COPY.duplicate;
  }
  return uploading ? FEEDBACK_COPY.uploadFailed : FEEDBACK_COPY.submitFailed;
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  photo: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  preview: { width: 72, height: 72, borderRadius: 8 },
});
