import type { DashboardGrowthRange } from "@/types/dashboard";

export const DASHBOARD_API = {
  admin: "/dashboard/admin",
  operator: "/dashboard/operator",
} as const;

export const DASHBOARD_RANGES: ReadonlyArray<{
  value: DashboardGrowthRange;
  label: string;
}> = [
  { value: "7d", label: "7 ngày qua" },
  { value: "30d", label: "30 ngày qua" },
  { value: "90d", label: "90 ngày qua" },
];

export const DASHBOARD_DATE_FORMAT = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Asia/Ho_Chi_Minh",
});

export const DASHBOARD_DATETIME_FORMAT = new Intl.DateTimeFormat("vi-VN", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Ho_Chi_Minh",
});

export const ROLE_LABELS: Readonly<Record<string, string>> = {
  driver: "Tài xế",
  operator: "Đơn vị vận hành",
  admin: "Quản trị viên",
};

export const OPERATOR_STATUS_LABELS: Readonly<Record<string, string>> = {
  active: "Đang hoạt động",
  pending: "Đang chờ",
  banned: "Bị khóa",
};

export const STATION_STATUS_LABELS: Readonly<Record<string, string>> = {
  open: "Đang mở",
  closed: "Đã đóng",
  temporarily_closed: "Tạm đóng",
  maintenance: "Bảo trì",
};

export const CONNECTOR_STATUS_LABELS: Readonly<Record<string, string>> = {
  available: "Sẵn sàng",
  occupied: "Đang sạc",
  maintenance: "Bảo trì",
  out_of_service: "Ngừng hoạt động",
};

export const REPORT_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: "Chờ xử lý",
  verified: "Đã xác nhận",
  rejected: "Đã từ chối",
};

export const DASHBOARD_COPY = {
  refresh: "Làm mới",
  loading: "Đang tải dữ liệu thống kê…",
  loadFailed: "Không thể tải dữ liệu Dashboard. Vui lòng thử lại.",
  retry: "Thử lại",
  noData: "Chưa có dữ liệu.",
  adminTitle: "Dashboard Quản trị hệ thống",
  adminDescription:
    "Tổng quan toàn mạng lưới, tăng trưởng, doanh thu VIP PayOS và chất lượng vận hành.",
  operatorTitle: "Dashboard Đơn vị vận hành",
  operatorDescription:
    "Theo dõi hiệu suất trạm sạc, đầu sạc, phản hồi tài xế và trạng thái bài viết thuộc phạm vi quản lý.",
  overviewSection: "A. Tổng quan hệ thống",
  growthSection: "B. Tăng trưởng theo thời gian",
  vipPaymentSection: "C. VIP & Thanh toán PayOS",
  qualitySection: "D. Chất lượng hệ thống",
  operatorStationSection: "A. Tổng quan trạm & đầu sạc",
  operatorQualitySection: "B. Chất lượng dịch vụ",
  operatorContentSection: "C. Nội dung & bài viết",
  totalUsers: "Tổng người dùng",
  totalOperators: "Tổng Operator",
  totalStations: "Tổng trạm sạc",
  totalConnectors: "Tổng đầu sạc",
  newStations: "Trạm mới",
  newUsers: "Người dùng mới",
  paidTransactions: "Giao dịch thành công",
  totalRevenue: "Tổng doanh thu VIP",
  revenueNote: "Chỉ tính các giao dịch PayOS đã PAID và kích hoạt VIP thành công.",
  pendingTransactions: "Giao dịch đang chờ",
  failedTransactions: "Giao dịch thất bại",
  activeVip: "VIP đang hoạt động",
  expiringVip: "VIP sắp hết hạn (7 ngày)",
  currentVipPrice: "Giá gói VIP hiện tại",
  totalReviews: "Tổng đánh giá",
  averageRating: "Điểm đánh giá TB",
  totalReports: "Tổng báo cáo",
  blogModeration: "Kiểm duyệt Blog",
  pendingBlogs: "Chờ duyệt",
  approvedPublishedBlogs: "Đã duyệt & xuất bản",
  publishedBlogs: "Tổng đã xuất bản",
  rejectedBlogs: "Bị từ chối",
  draftBlogs: "Bản nháp",
  archivedBlogs: "Đã lưu trữ",
  managedStations: "Trạm quản lý",
  managedConnectors: "Đầu sạc quản lý",
  stationsByStatus: "Trạm theo trạng thái",
  connectorsByStatus: "Đầu sạc theo trạng thái",
  connectorsByType: "Đầu sạc theo loại",
  reportsByStatus: "Báo cáo theo trạng thái",
  attentionStations: "Trạm có nhiều báo cáo cần chú ý",
  attentionEmpty: "Chưa có trạm nào phát sinh báo cáo sự cố.",
  totalPosts: "Tổng bài viết đã tạo",
  recentSubmissions: "Lịch sử gửi & cập nhật bài viết",
  recentSubmissionsEmpty: "Bạn chưa tạo bài viết nào.",
  stationName: "Tên trạm",
  stationStatus: "Trạng thái trạm",
  pendingReportCount: "Chờ xử lý",
  totalReportCount: "Tổng báo cáo",
  manageStations: "Quản lý trạm",
  manageBlogs: "Quản lý bài viết",
} as const;
