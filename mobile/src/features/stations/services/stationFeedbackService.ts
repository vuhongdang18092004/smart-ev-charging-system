import type { ImagePickerAsset } from 'expo-image-picker';
import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiPage, ApiSuccess } from '@/src/types/api';
import type { StationReview } from '../types/stationReview';

interface FeedbackImage {
  media_type: 'image';
  url: string;
  sort_order: number;
}

const imageUploadTimeoutMs = 35000;

export const stationFeedbackService = {
  async listReviews(id: string, page: number, signal: AbortSignal) {
    const { data } = await axiosClient.get<ApiSuccess<ApiPage<StationReview>>>(`/stations/${id}/reviews`, {
      params: { page, size: 5 }, signal,
    });
    return data.data;
  },
  async reviewStatus(id: string, signal: AbortSignal) {
    const { data } = await axiosClient.get<ApiSuccess<{ has_reviewed: boolean }>>(`/stations/${id}/reviews/me`, { signal });
    return data.data.has_reviewed;
  },
  async uploadImage(asset: ImagePickerAsset) {
    const form = new FormData();
    if (asset.file) form.append('file', asset.file);
    else {
      // React Native FormData accepts a local URI instead of a browser File.
      form.append('file', {
        uri: asset.uri,
        name: asset.fileName ?? 'feedback-image',
        type: asset.mimeType ?? 'application/octet-stream',
      } as unknown as Blob);
    }
    const { data } = await axiosClient.post<ApiSuccess<{ url: string }>>('/feedback/images', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: imageUploadTimeoutMs,
    });
    return data.data.url;
  },
  async createReview(id: string, rating: number, comment: string, media: FeedbackImage[]) {
    await axiosClient.post(`/stations/${id}/reviews`, { rating, comment, media });
  },
  async createReport(id: string, issueType: string, note: string, media: FeedbackImage[]) {
    await axiosClient.post(`/stations/${id}/reports`, { issue_type: issueType, note, media });
  },
};
