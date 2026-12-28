export type DashboardGrowthRange = "7d" | "30d" | "90d";

export interface AdminDashboardOverview {
  total_users: number;
  users_by_role: Record<string, number>;
  total_operators: number;
  operators_by_status: Record<string, number>;
  total_stations: number;
  stations_by_status: Record<string, number>;
  total_connectors: number;
  connectors_by_status: Record<string, number>;
}

export interface AdminDashboardDailyPoint {
  date: string;
  new_stations: number;
  new_users: number;
}

export interface AdminDashboardGrowth {
  range: DashboardGrowthRange;
  range_days: number;
  new_stations: number;
  new_users: number;
  series: AdminDashboardDailyPoint[];
}

export interface AdminDashboardVipPayment {
  paid_transactions: number;
  total_revenue_vnd: number;
  pending_transactions: number;
  failed_transactions: number;
  cancelled_transactions: number;
  expired_transactions: number;
  review_required_transactions: number;
  active_vip_memberships: number;
  expiring_soon_vip_memberships: number;
  current_vip_price_vnd: number;
}

export interface AdminDashboardQuality {
  total_reviews: number;
  average_rating: number;
  total_reports: number;
  reports_by_status: Record<string, number>;
  total_blogs: number;
  pending_blogs: number;
  approved_published_blogs: number;
  published_blogs: number;
  rejected_blogs: number;
  draft_blogs: number;
  archived_blogs: number;
}

export interface AdminDashboardData {
  overview: AdminDashboardOverview;
  growth: AdminDashboardGrowth;
  vip_payment: AdminDashboardVipPayment;
  quality: AdminDashboardQuality;
}

export interface OperatorConnectorTypeCount {
  code: string;
  name: string;
  current_type: "AC" | "DC" | string;
  count: number;
}

export interface OperatorStationOverview {
  total_stations: number;
  stations_by_status: Record<string, number>;
  total_connectors: number;
  connectors_by_status: Record<string, number>;
  connectors_by_type: OperatorConnectorTypeCount[];
}

export interface OperatorAttentionStation {
  station_id: string;
  station_name: string;
  station_status: string;
  total_reports: number;
  pending_reports: number;
}

export interface OperatorServiceQuality {
  total_reviews: number;
  average_rating: number;
  total_reports: number;
  reports_by_status: Record<string, number>;
  attention_stations: OperatorAttentionStation[];
}

export type DashboardBlogStatus =
  | "DRAFT"
  | "PENDING_REVIEW"
  | "REJECTED"
  | "PUBLISHED"
  | "ARCHIVED";

export interface OperatorRecentBlogSubmission {
  id: string;
  title: string;
  status: DashboardBlogStatus;
  created_at: string;
  updated_at: string | null;
  reviewed_at: string | null;
  published_at: string | null;
  rejection_reason: string | null;
}

export interface OperatorContentSummary {
  total_blogs: number;
  pending_blogs: number;
  approved_blogs: number;
  rejected_blogs: number;
  draft_blogs: number;
  archived_blogs: number;
  recent_submissions: OperatorRecentBlogSubmission[];
}

export interface OperatorDashboardData {
  stations: OperatorStationOverview;
  quality: OperatorServiceQuality;
  content: OperatorContentSummary;
}
