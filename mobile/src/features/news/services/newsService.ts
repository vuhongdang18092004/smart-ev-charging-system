import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiPage, ApiSuccess } from '@/src/types/api';

interface NewsItem {
  id: string;
  title: string;
  slug: string;
  summary?: string;
  thumbnail_url?: string;
  published_at: string;
}

interface NewsArticle extends NewsItem {
  content: string;
}

const newsPath = '/public/blog-posts';

export const newsService = {
  async list(page: number, signal: AbortSignal, keyword = '') {
    const response = await axiosClient.get<ApiSuccess<ApiPage<NewsItem>>>(newsPath, { signal, params: { page, size: 10, keyword: keyword || undefined } });
    return response.data.data;
  },
  async detail(slug: string, signal: AbortSignal) {
    const response = await axiosClient.get<ApiSuccess<NewsArticle>>(`${newsPath}/${encodeURIComponent(slug)}`, { signal });
    return response.data.data;
  },
};
