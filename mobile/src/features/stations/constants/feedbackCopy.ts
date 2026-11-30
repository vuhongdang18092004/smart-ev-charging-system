export const MAX_FEEDBACK_IMAGES = 4;
export const MAX_FEEDBACK_IMAGE_BYTES = 5 * 1024 * 1024;

export const FEEDBACK_COPY = {
  reviews: 'Đánh giá về trạm',
  rateStation: 'Đánh giá trạm sạc',
  emptyReviews: 'Chưa có đánh giá nào cho trạm này.',
  yourReview: 'Đánh giá của bạn',
  driverReview: 'Đánh giá của tài xế',
  ratingLabel: (rating: number) => `${rating}/5 sao`,
  viewVideo: 'Xem video đính kèm',
  photos: 'Ảnh đính kèm',
  photoLimit: `Tối đa ${MAX_FEEDBACK_IMAGES} ảnh, mỗi ảnh không quá 5 MB. Chấp nhận JPEG, PNG và WebP.`,
  selectPhotos: 'Chọn ảnh từ thư viện',
  removePhoto: 'Xóa ảnh',
  photoPreview: (index: number) => `Ảnh đính kèm ${index + 1}`,
  tooLarge: 'Mỗi ảnh phải có dung lượng tối đa 5 MB.',
  unsupported: 'Vui lòng chọn ảnh JPEG, PNG hoặc WebP hợp lệ.',
  pickerFailed: 'Không mở được thư viện ảnh. Vui lòng thử lại.',
  uploadFailed: 'Không tải được ảnh. Vui lòng thử lại.',
  submitFailed: 'Không gửi được phản hồi. Vui lòng thử lại.',
  forbidden: 'Tài khoản hiện tại không được phép gửi phản hồi.',
  duplicate: 'Bạn đã đánh giá trạm này.',
  sentReview: 'Đã gửi đánh giá.',
  sentReport: 'Đã gửi báo cáo sự cố.',
  sending: 'Đang gửi…',
};
