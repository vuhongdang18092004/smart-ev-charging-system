export interface StationReview {
  id: string;
  driver_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  media: {
    id: string;
    media_type: 'image' | 'video';
    url: string;
    thumbnail_url: string | null;
    sort_order: number;
  }[];
}
