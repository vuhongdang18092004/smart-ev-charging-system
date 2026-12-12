"use client";

import { formatVnd } from "@/lib/format-vnd";
import { SectionHeading } from "@/components/features/management/section-heading";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BaseInput } from "@/components/base/base-input";
import { BaseButton } from "@/components/base/base-button";
import { VIP_COPY as copy } from "@/constants/vip";
import { vipPriceInput } from "@/schemas/vip";
import { vipService } from "@/services/vip-service";

export function VipPricePanel() {
  const [price, setPrice] = useState<number>();
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    vipService.config(controller.signal).then((data) => {
      if (!controller.signal.aborted) {
        setPrice(data.vip_price_vnd);
        setDraft(String(data.vip_price_vnd));
      }
    }).catch(() => { if (!controller.signal.aborted) setError(copy.failed); });
    return () => controller.abort();
  }, [attempt]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || price === undefined) return;
    setSaved(false);
    const parsed = vipPriceInput.safeParse(draft);
    if (!parsed.success) { setError(copy.invalid); return; }
    lock.current = true;
    setError("");
    setBusy(true);
    try {
      const updated = await vipService.update(parsed.data);
      setPrice(updated.vip_price_vnd);
      setDraft(String(updated.vip_price_vnd));
      setSaved(true);
    } catch { setError(copy.failed); }
    finally { lock.current = false; setBusy(false); }
  }

  return <section className="max-w-2xl space-y-5">
    <SectionHeading title={copy.config} />
    <div className="space-y-4 rounded-2xl border border-line bg-surface p-6 shadow-xs">
      {price === undefined ? error
        ? <BaseButton onClick={() => { setError(""); setAttempt(attempt + 1); }}>{copy.retry}</BaseButton>
        : <p role="status" className="text-sm text-muted">{copy.loading}</p>
        : <>
          <p className="text-ink">{copy.current} <strong className="text-brand-ink">{formatVnd(price)}</strong></p>
          <p className="text-sm text-muted">{copy.note}</p>
          <form onSubmit={save} className="space-y-4">
            <BaseInput label={copy.price} value={draft} inputMode="numeric" disabled={busy} onChange={(event) => {
              setDraft(event.target.value); setSaved(false); setError("");
            }} />
            <div className="flex flex-wrap gap-2">
              <BaseButton type="submit" variant="primary" disabled={busy || draft === String(price)}>{busy ? copy.busy : copy.save}</BaseButton>
              <BaseButton type="button" variant="secondary" disabled={busy} onClick={() => { setDraft(String(price)); setError(""); setSaved(false); }}>{copy.cancel}</BaseButton>
            </div>
          </form>
        </>}
      {error && <p role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink">{error}</p>}
      {saved && <p role="status" className="rounded-xl border border-brand/25 bg-brand-soft p-3 text-sm font-medium text-brand-ink">{copy.saved}</p>}
    </div>
    <ul className="space-y-2 rounded-2xl border border-line bg-surface p-6 text-sm text-muted shadow-xs">
      {copy.rules.map((rule) => <li key={rule}>{rule}</li>)}
    </ul>
  </section>;
}
