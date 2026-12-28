"use client";

import { useState } from "react";
import { BaseButton } from "@/components/base/base-button";
import { DASHBOARD_COPY, DASHBOARD_DATE_FORMAT } from "@/constants/dashboard";
import type { AdminDashboardDailyPoint } from "@/types/dashboard";

type Tone = "default" | "brand" | "warning" | "danger";

const TONE_BADGE: Record<Tone, string> = {
  default: "bg-surface-muted text-muted",
  brand: "bg-brand-soft text-brand-ink",
  warning: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  danger: "bg-danger-soft text-danger-ink",
};

export function KpiCard({
  label,
  value,
  hint,
  badge,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  badge?: string;
  tone?: Tone;
}) {
  return (
    <article className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-muted">{label}</p>
        {badge && (
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE_BADGE[tone]}`}
          >
            {badge}
          </span>
        )}
      </div>
      <p className="mt-2.5 text-2xl font-bold tracking-tight text-ink sm:text-3xl">
        {typeof value === "number" ? value.toLocaleString("vi-VN") : value}
      </p>
      {hint && <p className="mt-1.5 text-xs text-muted">{hint}</p>}
    </article>
  );
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
  colorClass?: string;
}

export function BreakdownBarList({
  items,
  emptyText = DASHBOARD_COPY.noData,
}: {
  items: BreakdownItem[];
  emptyText?: string;
}) {
  const total = items.reduce((acc, item) => acc + item.count, 0);
  if (items.length === 0) {
    return <p className="text-sm text-muted">{emptyText}</p>;
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => {
        const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
        return (
          <li key={item.key} className="space-y-1.5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium text-ink">{item.label}</span>
              <span className="tabular-nums text-muted">
                <strong className="font-semibold text-ink">
                  {item.count.toLocaleString("vi-VN")}
                </strong>{" "}
                ({pct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
              <div
                className={`h-full rounded-full transition-all ${item.colorClass ?? "bg-brand"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function GrowthLineChart({
  series,
}: {
  series: AdminDashboardDailyPoint[];
}) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (series.length === 0) {
    return <p className="text-sm text-muted">{DASHBOARD_COPY.noData}</p>;
  }

  const width = 760;
  const height = 240;
  const padLeft = 40;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxValue = Math.max(
    1,
    ...series.map((p) => Math.max(p.new_stations, p.new_users)),
  );
  const yTicks = [0, Math.ceil(maxValue / 2), maxValue];

  const xAt = (idx: number) =>
    series.length === 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (series.length - 1)) * plotW;
  const yAt = (val: number) => padTop + plotH - (val / maxValue) * plotH;

  const stationPoints = series
    .map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.new_stations).toFixed(1)}`)
    .join(" ");
  const userPoints = series
    .map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.new_users).toFixed(1)}`)
    .join(" ");

  const labelStep = Math.max(1, Math.ceil(series.length / 6));
  const hovered = hoveredIndex !== null ? series[hoveredIndex] : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="size-2.5 rounded-full bg-emerald-500" />
            {DASHBOARD_COPY.newStations}
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-ink">
            <span className="size-2.5 rounded-full bg-sky-500" />
            {DASHBOARD_COPY.newUsers}
          </span>
        </div>
        {hovered ? (
          <div className="rounded-lg bg-surface-muted px-2.5 py-1 text-ink">
            <span className="font-semibold">
              {DASHBOARD_DATE_FORMAT.format(new Date(`${hovered.date}T00:00:00+07:00`))}
            </span>
            {": "}
            <span>{hovered.new_stations} trạm mới</span>
            {" · "}
            <span>{hovered.new_users} người dùng mới</span>
          </div>
        ) : (
          <span className="text-muted">Di chuột lên biểu đồ để xem chi tiết từng ngày</span>
        )}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-60 w-full min-w-[480px]"
          role="img"
          aria-label={DASHBOARD_COPY.growthSection}
          onMouseLeave={() => setHoveredIndex(null)}
        >
          {yTicks.map((tick) => {
            const y = yAt(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  className="text-line"
                  strokeDasharray={tick === 0 ? undefined : "4 4"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-muted text-[11px]"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="#0ea5e9"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={userPoints}
          />
          <polyline
            fill="none"
            stroke="#10b981"
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={stationPoints}
          />

          {series.map((point, idx) => {
            const x = xAt(idx);
            const showLabel = idx % labelStep === 0 || idx === series.length - 1;
            const isHovered = hoveredIndex === idx;
            return (
              <g key={point.date}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-muted text-[11px]"
                  >
                    {DASHBOARD_DATE_FORMAT.format(new Date(`${point.date}T00:00:00+07:00`))}
                  </text>
                )}
                {isHovered && (
                  <line
                    x1={x}
                    y1={padTop}
                    x2={x}
                    y2={padTop + plotH}
                    stroke="currentColor"
                    className="text-muted/50"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={x}
                  cy={yAt(point.new_users)}
                  r={isHovered ? 4.5 : 2.5}
                  fill="#0ea5e9"
                />
                <circle
                  cx={x}
                  cy={yAt(point.new_stations)}
                  r={isHovered ? 4.5 : 2.5}
                  fill="#10b981"
                />
                <rect
                  x={x - plotW / Math.max(series.length, 1) / 2}
                  y={padTop}
                  width={Math.max(8, plotW / Math.max(series.length, 1))}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIndex(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label={DASHBOARD_COPY.loading}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-2xl border border-line bg-surface p-5"
          />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-2xl border border-line bg-surface p-5" />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="h-56 animate-pulse rounded-2xl border border-line bg-surface p-5" />
        <div className="h-56 animate-pulse rounded-2xl border border-line bg-surface p-5" />
      </div>
    </div>
  );
}

export function DashboardError({
  message = DASHBOARD_COPY.loadFailed,
  onRetry,
}: {
  message?: string;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-danger/30 bg-danger-soft p-5"
    >
      <p className="text-sm font-medium text-danger-ink">{message}</p>
      <BaseButton size="sm" variant="secondary" onClick={onRetry}>
        {DASHBOARD_COPY.retry}
      </BaseButton>
    </div>
  );
}
