"use client";

import { useEffect, useState } from "react";
import { SectionHeading } from "@/components/features/management/section-heading";
import {
  DASHBOARD_COPY as copy,
  DASHBOARD_RANGES,
  OPERATOR_STATUS_LABELS,
  REPORT_STATUS_LABELS,
  ROLE_LABELS,
  STATION_STATUS_LABELS,
} from "@/constants/dashboard";
import { formatVnd } from "@/lib/format-vnd";
import { dashboardService } from "@/services/dashboard-service";
import type { AdminDashboardData, DashboardGrowthRange } from "@/types/dashboard";
import { errorMessage } from "@/utils/form-errors";
import {
  BreakdownBarList,
  DashboardError,
  DashboardSkeleton,
  GrowthLineChart,
  KpiCard,
  SectionCard,
} from "./dashboard-primitives";

function toBreakdown(
  counts: Record<string, number>,
  labels: Readonly<Record<string, string>>,
  colors?: Readonly<Record<string, string>>,
) {
  return Object.entries(counts).map(([key, count]) => ({
    key,
    label: labels[key] ?? key,
    count,
    colorClass: colors?.[key],
  }));
}

export function AdminDashboard() {
  const [range, setRange] = useState<DashboardGrowthRange>("30d");
  const [data, setData] = useState<AdminDashboardData>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    dashboardService
      .getAdmin(range, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
          setLoading(false);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(cause);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [range, reloadKey]);

  function triggerReload(nextRange: DashboardGrowthRange = range) {
    setLoading(true);
    setError(undefined);
    setRange(nextRange);
    setReloadKey((prev) => prev + 1);
  }

  return (
    <div className="space-y-8">
      <SectionHeading
        title={copy.adminTitle}
        description={copy.adminDescription}
        action={copy.refresh}
        disabled={loading}
        onAction={() => triggerReload()}
      />

      {loading && !data ? (
        <DashboardSkeleton />
      ) : error ? (
        <DashboardError
          message={errorMessage(error) || copy.loadFailed}
          onRetry={() => triggerReload()}
        />
      ) : data ? (
        <div className="space-y-8">
          {/* A. Tổng quan hệ thống */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{copy.overviewSection}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label={copy.totalUsers}
                value={data.overview.total_users}
                hint={`Tài xế: ${(data.overview.users_by_role.driver ?? 0).toLocaleString("vi-VN")} · Operator: ${(data.overview.users_by_role.operator ?? 0).toLocaleString("vi-VN")}`}
                tone="brand"
              />
              <KpiCard
                label={copy.totalOperators}
                value={data.overview.total_operators}
                hint={`Hoạt động: ${(data.overview.operators_by_status.active ?? 0).toLocaleString("vi-VN")} · Chờ: ${(data.overview.operators_by_status.pending ?? 0).toLocaleString("vi-VN")}`}
              />
              <KpiCard
                label={copy.totalStations}
                value={data.overview.total_stations}
                hint={`Đang mở: ${(data.overview.stations_by_status.open ?? 0).toLocaleString("vi-VN")} · Bảo trì: ${(data.overview.stations_by_status.maintenance ?? 0).toLocaleString("vi-VN")}`}
                tone="brand"
              />
              <KpiCard
                label={copy.totalConnectors}
                value={data.overview.total_connectors}
                hint={`Sẵn sàng: ${(data.overview.connectors_by_status.available ?? 0).toLocaleString("vi-VN")} · Đang sạc: ${(data.overview.connectors_by_status.occupied ?? 0).toLocaleString("vi-VN")}`}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <SectionCard title="Phân bổ người dùng theo vai trò">
                <BreakdownBarList
                  items={toBreakdown(data.overview.users_by_role, ROLE_LABELS, {
                    driver: "bg-sky-500",
                    operator: "bg-emerald-500",
                    admin: "bg-indigo-500",
                  })}
                />
              </SectionCard>
              <SectionCard title="Trạng thái đơn vị vận hành">
                <BreakdownBarList
                  items={toBreakdown(
                    data.overview.operators_by_status,
                    OPERATOR_STATUS_LABELS,
                    {
                      active: "bg-emerald-500",
                      pending: "bg-amber-500",
                      banned: "bg-rose-500",
                    },
                  )}
                />
              </SectionCard>
              <SectionCard title={copy.stationsByStatus}>
                <BreakdownBarList
                  items={toBreakdown(
                    data.overview.stations_by_status,
                    STATION_STATUS_LABELS,
                    {
                      open: "bg-emerald-500",
                      maintenance: "bg-amber-500",
                      temporarily_closed: "bg-orange-500",
                      closed: "bg-slate-400",
                    },
                  )}
                />
              </SectionCard>
            </div>
          </section>

          {/* B. Tăng trưởng */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{copy.growthSection}</h2>
            <SectionCard
              title={`Biến động trong ${data.growth.range_days} ngày gần nhất`}
              subtitle={`${copy.newStations}: ${data.growth.new_stations.toLocaleString("vi-VN")} · ${copy.newUsers}: ${data.growth.new_users.toLocaleString("vi-VN")}`}
              action={
                <div className="inline-flex rounded-xl border border-line bg-workspace p-1">
                  {DASHBOARD_RANGES.map((option) => {
                    const active = range === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => triggerReload(option.value)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                          active
                            ? "bg-brand text-on-brand shadow-2xs"
                            : "text-muted hover:text-ink"
                        }`}
                      >
                        {option.label}
                      </button>
                    );
                  })}
                </div>
              }
            >
              <GrowthLineChart series={data.growth.series} />
            </SectionCard>
          </section>

          {/* C. VIP và Payment */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{copy.vipPaymentSection}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label={copy.totalRevenue}
                value={formatVnd(data.vip_payment.total_revenue_vnd)}
                hint={copy.revenueNote}
                badge={`${data.vip_payment.paid_transactions.toLocaleString("vi-VN")} đơn PAID`}
                tone="brand"
              />
              <KpiCard
                label={copy.paidTransactions}
                value={data.vip_payment.paid_transactions}
                hint={`Giá VIP hiện tại: ${formatVnd(data.vip_payment.current_vip_price_vnd)}`}
                tone="brand"
              />
              <KpiCard
                label={copy.pendingTransactions}
                value={data.vip_payment.pending_transactions}
                hint={`Cần đối soát: ${data.vip_payment.review_required_transactions.toLocaleString("vi-VN")}`}
                tone={data.vip_payment.pending_transactions > 0 ? "warning" : "default"}
              />
              <KpiCard
                label={copy.failedTransactions}
                value={data.vip_payment.failed_transactions}
                hint={`Đã hủy: ${data.vip_payment.cancelled_transactions.toLocaleString("vi-VN")} · Hết hạn: ${data.vip_payment.expired_transactions.toLocaleString("vi-VN")}`}
                tone={data.vip_payment.failed_transactions > 0 ? "danger" : "default"}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <SectionCard
                title="Trạng thái giao dịch PayOS"
                subtitle="Phân tách trạng thái đơn thanh toán PayOS khỏi doanh thu thực nhận."
              >
                <BreakdownBarList
                  items={[
                    {
                      key: "PAID",
                      label: "Đã thanh toán & kích hoạt VIP (PAID)",
                      count: data.vip_payment.paid_transactions,
                      colorClass: "bg-emerald-500",
                    },
                    {
                      key: "PENDING",
                      label: "Đang chờ thanh toán (CREATING / PENDING)",
                      count: data.vip_payment.pending_transactions,
                      colorClass: "bg-amber-500",
                    },
                    {
                      key: "FAILED",
                      label: "Thất bại (FAILED)",
                      count: data.vip_payment.failed_transactions,
                      colorClass: "bg-rose-500",
                    },
                    {
                      key: "CANCELLED",
                      label: "Đã hủy (CANCELLED)",
                      count: data.vip_payment.cancelled_transactions,
                      colorClass: "bg-slate-400",
                    },
                    {
                      key: "EXPIRED",
                      label: "Hết hạn (EXPIRED)",
                      count: data.vip_payment.expired_transactions,
                      colorClass: "bg-slate-500",
                    },
                    {
                      key: "REVIEW_REQUIRED",
                      label: "Cần đối soát (REVIEW_REQUIRED)",
                      count: data.vip_payment.review_required_transactions,
                      colorClass: "bg-orange-500",
                    },
                  ]}
                />
              </SectionCard>

              <SectionCard
                title="Trạng thái kích hoạt VIP Membership"
                subtitle="Đo trực tiếp từ driver_memberships.vip_expires_at > thời điểm hiện tại."
              >
                <div className="grid gap-4 sm:grid-cols-2">
                  <KpiCard
                    label={copy.activeVip}
                    value={data.vip_payment.active_vip_memberships}
                    hint="Tài xế đang có hiệu lực VIP"
                    tone="brand"
                  />
                  <KpiCard
                    label={copy.expiringVip}
                    value={data.vip_payment.expiring_soon_vip_memberships}
                    hint="Sắp hết hạn trong 7 ngày tới"
                    tone={
                      data.vip_payment.expiring_soon_vip_memberships > 0
                        ? "warning"
                        : "default"
                    }
                  />
                </div>
              </SectionCard>
            </div>
          </section>

          {/* D. Chất lượng hệ thống */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{copy.qualitySection}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label={copy.totalReviews}
                value={data.quality.total_reviews}
                hint="Đánh giá trên các trạm đang hoạt động"
              />
              <KpiCard
                label={copy.averageRating}
                value={`${Number(data.quality.average_rating).toFixed(2)} / 5`}
                hint="Trung bình cộng điểm rating của tất cả review"
                tone="brand"
              />
              <KpiCard
                label={copy.totalReports}
                value={data.quality.total_reports}
                hint={`Chờ xử lý: ${(data.quality.reports_by_status.pending ?? 0).toLocaleString("vi-VN")}`}
                tone={
                  (data.quality.reports_by_status.pending ?? 0) > 0
                    ? "warning"
                    : "default"
                }
              />
              <KpiCard
                label={copy.blogModeration}
                value={data.quality.total_blogs}
                hint={`Chờ duyệt: ${data.quality.pending_blogs.toLocaleString("vi-VN")} · Đã xuất bản: ${data.quality.published_blogs.toLocaleString("vi-VN")}`}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              <SectionCard title={copy.reportsByStatus}>
                <BreakdownBarList
                  items={toBreakdown(
                    data.quality.reports_by_status,
                    REPORT_STATUS_LABELS,
                    {
                      pending: "bg-amber-500",
                      verified: "bg-emerald-500",
                      rejected: "bg-rose-500",
                    },
                  )}
                />
              </SectionCard>
              <SectionCard
                title={copy.blogModeration}
                subtitle={`Trong hệ thống hiện tại, duyệt bài đồng nghĩa xuất bản (có ${data.quality.approved_published_blogs.toLocaleString("vi-VN")} bài đã được reviewer duyệt).`}
              >
                <BreakdownBarList
                  items={[
                    {
                      key: "PENDING_REVIEW",
                      label: copy.pendingBlogs,
                      count: data.quality.pending_blogs,
                      colorClass: "bg-amber-500",
                    },
                    {
                      key: "PUBLISHED",
                      label: copy.publishedBlogs,
                      count: data.quality.published_blogs,
                      colorClass: "bg-emerald-500",
                    },
                    {
                      key: "REJECTED",
                      label: copy.rejectedBlogs,
                      count: data.quality.rejected_blogs,
                      colorClass: "bg-rose-500",
                    },
                    {
                      key: "DRAFT",
                      label: copy.draftBlogs,
                      count: data.quality.draft_blogs,
                      colorClass: "bg-slate-400",
                    },
                    {
                      key: "ARCHIVED",
                      label: copy.archivedBlogs,
                      count: data.quality.archived_blogs,
                      colorClass: "bg-slate-500",
                    },
                  ]}
                />
              </SectionCard>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
