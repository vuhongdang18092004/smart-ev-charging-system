import { ApiError } from '@/src/lib/api/apiError';

export const prompts = [
  'Cho tôi thông tin xe BYD ATTO 3.',
  'So sánh VinFast VF 5 và BYD ATTO 3.',
  'Xe của tôi còn 30% pin thì đi được bao xa?',
  'Sạc xe của tôi từ 20% lên 80% với giá 4.000 đồng/kWh hết bao nhiêu?',
  'Xe của tôi sạc từ 20% lên 80% bằng cổng DC 60 kW mất bao lâu?',
  'Xe của tôi có sạc được tại trạm vừa xem không?',
  'Mở danh sách trạm yêu thích của tôi.',
  'Tìm trạm sạc trong vòng 5 km quanh tôi.',
  'Tìm trạm VinFast quanh Đại học Phenikaa trong 5 km.',
  'Tìm trạm hỗ trợ BYD có cổng CCS2 từ 60 kW đang khả dụng.',
  'Tìm trạm có giá dưới 5.000 đồng/kWh ở Hà Đông.',
  'CCS2 và Type 2 khác nhau như thế nào?',
  'Công suất sạc AC và DC khác nhau như thế nào?',
  'Pin dự phòng có ý nghĩa gì?',
  'Làm thế nào để bảo vệ pin xe điện?',
];
const errors: Record<string, string> = {
  'error.ai-active': 'Hội thoại đang có câu trả lời. Hãy chờ hoặc bấm dừng.',
  'error.ai-not-configured': 'Máy chủ chưa cấu hình trợ lý AI.',
  'error.ai-upstream-limit': 'Gemini đã chạm hạn mức. Hãy thử lại sau.',
  'error.ai-upstream-auth': 'Gemini từ chối thông tin xác thực của máy chủ.',
  'error.ai-timeout': 'Trợ lý mất quá nhiều thời gian để trả lời.',
  'error.ai-upstream': 'Gemini tạm thời không khả dụng.',
  'error.ai-interrupted': 'Máy chủ đã gián đoạn câu trả lời. Bạn có thể thử lại.',
  'error.ai-busy': 'Trợ lý đang bận. Hãy thử lại sau.',
  'error.ai-response-blocked': 'Gemini không thể trả lời yêu cầu này.',
  'error.ai-idempotency-conflict': 'Yêu cầu đã được dùng cho nội dung khác.',
};
export function chatError(error: unknown, fallback = 'Thao tác chưa thành công. Hãy thử lại.') {
  if (!(error instanceof ApiError)) return fallback;
  if (error.code && errors[error.code]) return errors[error.code];
  if (error.status === 401 || error.status === 403) return 'Phiên đăng nhập không còn hợp lệ.';
  if (error.status === 404) return 'Không tìm thấy hội thoại hoặc tin nhắn.';
  if (error.kind === 'network') return 'Không kết nối được. Hãy kiểm tra Internet.';
  if (error.kind === 'timeout') return 'Yêu cầu hết thời gian chờ.';
  if (error.status && error.status >= 500) return 'Máy chủ ChargeOps tạm thời không khả dụng.';
  return fallback;
}
export const generationError = (code?: string | null) => errors[code ?? ''] ?? 'Trợ lý chưa thể trả lời.';
