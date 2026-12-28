"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BaseTable } from "@/components/base/base-table";
import { SectionHeading } from "@/components/features/management/section-heading";
import { BLOG_ROUTE, BLOG_STATUS_LABELS } from "@/constants/blog";
import {
  CONNECTOR_STATUS_LABELS,
  DASHBOARD_COPY as copy,
  DASHBOARD_DATETIME_FORMAT,
  REPORT_STATUS_LABELS,
  STATION_STATUS_LABELS,
} from "@/constants/dashboard";
import { ROUTES } from "@/constants/management";
import { dashboardService } from "@/services/dashboard-service";
import type { OperatorDashboardData } from "@/types/dashboard";
import { errorMessage } from "@/utils/form-errors";
import {
  BreakdownBarList,
  DashboardError,
  DashboardSkeleton,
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

export function OperatorDashboard() {
  const [data, setData] = useState<OperatorDashboardData>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>();
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    dashboardService
      .getOperator(controller.signal)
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
  }, [reloadKey]);

  function triggerReload() {
    setLoading(true);
    setError(undefined);
    setReloadKey((prev) => prev + 1);
  }

  return (
    <div className="space-y-8">
      <SectionHeading
        title={copy.operatorTitle}
        description={copy.operatorDescription}
        action={copy.refresh}
        disabled={loading}
        onAction={triggerReload}
      />

      {loading && !data ? (
        <DashboardSkeleton />
      ) : error ? (
        <DashboardError
          message={errorMessage(error) || copy.loadFailed}
          onRetry={triggerReload}
        />
      ) : data ? (
        <div className="space-y-8">
          {/* A. Tổng quan trạm & đầu sạc */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">
                {copy.operatorStationSection}
              </h2>
              <Link
                href={ROUTES.stations}
                className="text-sm font-medium text-brand hover:underline"
              >
                {copy.manageStations} →
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <KpiCard
                label={copy.managedStations}
                value={data.stations.total_stations}
                hint={`Đang mở: ${(data.stations.stations_by_status.open ?? 0).toLocaleString("vi-VN")} · Bảo trì: ${(data.stations.stations_by_status.maintenance ?? 0).toLocaleString("vi-VN")}`}
                tone="brand"
              />
              <KpiCard
                label={copy.managedConnectors}
                value={data.stations.total_connectors}
                hint={`Sẵn sàng: ${(data.stations.connectors_by_status.available ?? 0).toLocaleString("vi-VN")} · Đang sạc: ${(data.stations.connectors_by_status.occupied ?? 0).toLocaleString("vi-VN")}`}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <SectionCard title={copy.stationsByStatus}>
                <BreakdownBarList
                  items={toBreakdown(
                    data.stations.stations_by_status,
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

              <SectionCard title={copy.connectorsByStatus}>
                <BreakdownBarList
                  items={toBreakdown(
                    data.stations.connectors_by_status,
                    CONNECTOR_STATUS_LABELS,
                    {
                      available: "bg-emerald-500",
                      occupied: "bg-sky-500",
                      maintenance: "bg-amber-500",
                      out_of_service: "bg-rose-500",
                    },
                  )}
                />
              </SectionCard>

              <SectionCard title={copy.connectorsByType}>
                <BreakdownBarList
                  items={data.stations.connectors_by_type.map((item) => ({
                    key: item.code,
                    label: `${item.name} (${item.code} · ${item.current_type})`,
                    count: item.count,
                    colorClass:
                      item.current_type === "DC" ? "bg-emerald-500" : "bg-sky-500",
                  }))}
                  emptyText="Chưa có đầu sạc nào được cấu hình."
                />
              </SectionCard>
            </div>
          </section>

          {/* B. Chất lượng dịch vụ */}
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">
              {copy.operatorQualitySection}
            </h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <KpiCard
                label={copy.averageRating}
                value={`${Number(data.quality.average_rating).toFixed(2)} / 5`}
                hint="Điểm trung bình từ review của các trạm thuộc đơn vị"
                tone="brand"
              />
              <KpiCard
                label={copy.totalReviews}
                value={data.quality.total_reviews}
                hint="Tổng lượt đánh giá nhận được"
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
            </div>

            <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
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
                title={copy.attentionStations}
                subtitle="Ưu tiên các trạm có nhiều báo cáo chờ xử lý nhất."
              >
                <BaseTable
                  caption={copy.attentionStations}
                  rows={data.quality.attention_stations}
                  getRowKey={(row) => row.station_id}
                  emptyMessage={copy.attentionEmpty}
                  columns={[
                    {
                      id: "name",
                      header: copy.stationName,
                      render: (row) => (
                        <span className="font-medium text-ink">
                          {row.station_name}
                        </span>
                      ),
                    },
                    {
                      id: "status",
                      header: copy.stationStatus,
                      render: (row) =>
                        STATION_STATUS_LABELS[row.station_status] ??
                        row.station_status,
                    },
                    {
                      id: "pending",
                      header: copy.pendingReportCount,
                      render: (row) => (
                        <span className="font-semibold text-amber-600 dark:text-amber-300">
                          {row.pending_reports.toLocaleString("vi-VN")}
                        </span>
                      ),
                    },
                    {
                      id: "total",
                      header: copy.totalReportCount,
                      render: (row) => row.total_reports.toLocaleString("vi-VN"),
                    },
                  ]}
                />
              </SectionCard>
            </div>
          </section>

          {/* C. Nội dung */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-ink">
                {copy.operatorContentSection}
              </h2>
              <Link
                href={BLOG_ROUTE}
                className="text-sm font-medium text-brand hover:underline"
              >
                {copy.manageBlogs} →
              </Link>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label={copy.totalPosts}
                value={data.content.total_blogs}
                hint={`Bản nháp: ${data.content.draft_blogs.toLocaleString("vi-VN")}`}
              />
              <KpiCard
                label={copy.pendingBlogs}
                value={data.content.pending_blogs}
                hint="Đang chờ Admin kiểm duyệt"
                tone={data.content.pending_blogs > 0 ? "warning" : "default"}
              />
              <KpiCard
                label={copy.approvedPublishedBlogs}
                value={data.content.approved_blogs}
                hint="Đã được duyệt và xuất bản công khai"
                tone="brand"
              />
              <KpiCard
                label={copy.rejectedBlogs}
                value={data.content.rejected_blogs}
                hint="Cần chỉnh sửa trước khi gửi lại"
                tone={data.content.rejected_blogs > 0 ? "danger" : "default"}
              />
            </div>

            <SectionCard
              title={copy.recentSubmissions}
              subtitle="5 bài viết cập nhật gần nhất của bạn (không có trường submitted_at riêng nên hiển thị theo mốc cập nhật/duyệt)."
            >
              {data.content.recent_submissions.length === 0 ? (
                <p className="text-sm text-muted">{copy.recentSubmissionsEmpty}</p>
              ) : (
                <ul className="divide-y divide-line">
                  {data.content.recent_submissions.map((post) => {
                    const timestamp =
                      post.reviewed_at ?? post.updated_at ?? post.created_at;
                    return (
                      <li
                        key={post.id}
                        className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-medium text-ink">{post.title}</p>
                          {post.rejection_reason && (
                            <p className="text-xs text-danger-ink">
                              Lý do từ chối: {post.rejection_reason}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1 text-right">
                          <span className="rounded-full bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink">
                            {BLOG_STATUS_LABELS[post.status]}
                          </span>
                          <span className="text-xs text-muted">
                            {DASHBOARD_DATETIME_FORMAT.format(new Date(timestamp))}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </SectionCard>
          </section>
        </div>
      ) : null}
    </div>
  );
}
