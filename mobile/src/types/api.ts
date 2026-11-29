export interface ApiSuccess<T> { success: true; data: T }
export interface ApiFailure { success: false; code?: string; message?: string }
export interface ApiPage<T> {
  content: T[];
  page: number;
  size: number;
  total_elements: number;
  total_pages: number;
}
