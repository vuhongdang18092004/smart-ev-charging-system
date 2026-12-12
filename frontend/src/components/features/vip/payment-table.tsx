"use client";

import { formatVnd } from "@/lib/format-vnd";
import { useEffect, useState } from "react";
import { BaseButton } from "@/components/base/base-button";
import { BaseModal } from "@/components/base/base-modal";
import { BasePagination } from "@/components/base/base-pagination";
import { BaseTable } from "@/components/base/base-table";
import { SectionHeading } from "@/components/features/management/section-heading";
import { EMAIL_STATUS_LABELS, PAYMENT_LABELS, VIP_COPY as copy, paymentDate } from "@/constants/vip";
import { paymentStatus } from "@/schemas/vip";
import { vipService } from "@/services/vip-service";
import type { AdminPayment, PaymentStatus } from "@/types/vip";

const date = (value?: string | null) => value ? paymentDate.format(new Date(value)) : copy.unavailable;

export function PaymentTable() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<PaymentStatus | "">("");
  const [data, setData] = useState<Awaited<ReturnType<typeof vipService.payments>>>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [detail, setDetail] = useState<AdminPayment>();

  useEffect(() => {
    const controller = new AbortController();
    vipService.payments(page, status, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setData(value); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [page, status, attempt]);

  function clearResult() { setData(undefined); setError(false); }

  return <section className="space-y-5">
    <SectionHeading title={copy.payments} />
    <div className="space-y-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
      <label className="flex flex-wrap items-center gap-3 text-sm font-medium text-ink">{copy.status}
        <select value={status} className="rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-ink shadow-2xs focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15" onChange={(event) => {
          const next = paymentStatus.safeParse(event.target.value);
          clearResult(); setPage(1); setStatus(next.success ? next.data : "");
        }}>
          <option value="">{copy.anyStatus}</option>
          {Object.entries(PAYMENT_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {error ? <div role="alert">{copy.failed} <BaseButton onClick={() => { clearResult(); setAttempt(attempt + 1); }}>{copy.retry}</BaseButton></div>
        : !data ? <p role="status">{copy.loading}</p> : <>
          <BaseTable caption={copy.payments} rows={data.content} getRowKey={(row) => row.payment.payment_id}
            emptyMessage={copy.empty} columns={[
              { id: "order", header: copy.order, render: ({ payment }) => payment.order_code },
              { id: "driver", header: copy.driver, render: (row) => <div className="min-w-36">
                <div>{row.driver_name ?? copy.unavailable}</div>
                <div className="[overflow-wrap:anywhere]">{row.driver_email ?? copy.unavailable}</div>
              </div> },
              { id: "amount", header: copy.amount, render: ({ payment }) => formatVnd(payment.amount_vnd) },
              { id: "status", header: copy.status, render: ({ payment }) => PAYMENT_LABELS[payment.status] },
              { id: "created", header: copy.created, render: ({ payment }) => date(payment.created_at) },
              { id: "paid", header: copy.paid, render: ({ payment }) => date(payment.paid_at) },
              { id: "fulfilled", header: copy.fulfillment, render: ({ payment }) => payment.fulfilled_at ? date(payment.fulfilled_at) : copy.pending },
              { id: "email", header: copy.emailStatus, render: (row) => <div>
                <div>{EMAIL_STATUS_LABELS[row.confirmation_email_status ?? "UNKNOWN"]}</div>
                {row.confirmation_email_sent_at && <div>{date(row.confirmation_email_sent_at)}</div>}
              </div> },
              { id: "detail", header: copy.detail, render: (row) => <BaseButton onClick={() => setDetail(row)}>{copy.detail}</BaseButton> },
            ]} />
          <BasePagination page={page} pageCount={data.total_pages} onPageChange={(next) => { clearResult(); setPage(next); }} />
        </>}
    </div>
    <BaseModal open={!!detail} title={copy.detail} onClose={() => setDetail(undefined)}>
      {detail && <dl className="divide-y divide-line">
        {[
          [copy.order, detail.payment.order_code], [copy.driverId, detail.user_id],
          [copy.driver, detail.driver_name ?? copy.unavailable], [copy.driverEmail, detail.driver_email ?? copy.unavailable],
          [copy.emailStatus, EMAIL_STATUS_LABELS[detail.confirmation_email_status ?? "UNKNOWN"]],
          [copy.emailSentAt, date(detail.confirmation_email_sent_at)],
          [copy.amount, formatVnd(detail.payment.amount_vnd)], [copy.method, copy.vietqr],
          [copy.status, PAYMENT_LABELS[detail.payment.status]], [copy.created, date(detail.payment.created_at)],
          [copy.expires, date(detail.payment.expires_at)], [copy.paid, date(detail.payment.paid_at)],
          [copy.fulfillment, detail.payment.fulfilled_at ? date(detail.payment.fulfilled_at) : copy.pending],
        ].map(([label, value]) => (
          <div key={label} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-4">
            <dt className="text-muted">{label}</dt>
            <dd className="font-medium text-ink [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>}
    </BaseModal>
  </section>;
}
