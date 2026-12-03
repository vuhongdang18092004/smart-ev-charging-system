export const VIP_ROUTES = { config: "/vip-membership", payments: "/payments" };
export const VIP_API = { config: "/admin/membership/config", payments: "/admin/payments" };
export const VIP_PRICE_MAX = 2_147_483_647;
export const VIP_PAGE_SIZE = 20;
export const EMAIL_STATUS_LABELS = {
  NOT_REQUESTED: "Chưa yêu cầu gửi",
  PENDING: "Chờ gửi",
  SENT: "Đã gửi qua SMTP",
  FAILED: "Gửi thất bại",
  SKIPPED: "Không gửi",
  UNKNOWN: "Không xác định",
} as const;
export const PAYMENT_LABELS = {
  CREATING: "Đang tạo", PENDING: "Chờ thanh toán", PAID: "Đã thanh toán",
  CANCELLED: "Đã hủy", EXPIRED: "Hết hạn", FAILED: "Thất bại", REVIEW_REQUIRED: "Cần đối soát",
} as const;
export const VIP_COPY = {
  config: "Quản lý gói VIP", payments: "Giao dịch thanh toán",
  price: "Giá VIP (VNĐ)", current: "Giá đang áp dụng",
  rules: ["Miễn phí 30 lượt mỗi chu kỳ 30 ngày", "VIP thêm 30 lượt, hiệu lực 30 ngày"],
  note: "Giá mới áp dụng cho đơn tạo sau khi lưu. Các đơn đã tạo giữ nguyên số tiền.",
  invalid: "Nhập số nguyên dương từ 1 đến 2.147.483.647 VNĐ.",
  save: "Lưu giá", cancel: "Hủy thay đổi", saved: "Đã cập nhật giá VIP.",
  busy: "Đang xử lý…", loading: "Đang tải…", failed: "Không tải hoặc lưu được dữ liệu.",
  retry: "Thử lại", anyStatus: "Tất cả trạng thái", empty: "Chưa có giao dịch phù hợp.",
  detail: "Chi tiết giao dịch", close: "Đóng", order: "Mã đơn", driver: "Tài xế", driverId: "ID tài xế",
  driverEmail: "Email tài xế", emailStatus: "Email xác nhận", emailSentAt: "Gửi SMTP lúc",
  amount: "Số tiền", status: "Trạng thái", created: "Ngày tạo", paid: "Thanh toán lúc",
  expires: "Hết hạn lúc", fulfillment: "Kích hoạt VIP", pending: "Chưa kích hoạt",
  method: "Phương thức", vietqr: "VietQR - PayOS", unavailable: "—",
};
export const vnd = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
export const paymentDate = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
});
