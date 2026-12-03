"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { BaseInput } from "@/components/base/base-input";
import { BaseButton } from "@/components/base/base-button";
import { VIP_COPY as copy, vnd } from "@/constants/vip";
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
    <h1 className="text-2xl font-semibold">{copy.config}</h1>
    <div className="space-y-4 rounded-xl border border-line bg-white p-5">
      {price === undefined ? error
        ? <BaseButton onClick={() => { setError(""); setAttempt(attempt + 1); }}>{copy.retry}</BaseButton>
        : <p role="status">{copy.loading}</p>
        : <>
          <p>{copy.current} <strong>{vnd.format(price)}</strong></p>
          <p className="text-sm text-slate-600">{copy.note}</p>
          <form onSubmit={save} className="space-y-4">
            <BaseInput label={copy.price} value={draft} inputMode="numeric" disabled={busy} onChange={(event) => {
              setDraft(event.target.value); setSaved(false); setError("");
            }} />
            <div className="flex flex-wrap gap-2">
              <BaseButton type="submit" disabled={busy || draft === String(price)}>{busy ? copy.busy : copy.save}</BaseButton>
              <BaseButton type="button" disabled={busy} onClick={() => { setDraft(String(price)); setError(""); setSaved(false); }}>{copy.cancel}</BaseButton>
            </div>
          </form>
        </>}
      {error && <p role="alert">{error}</p>}
      {saved && <p role="status">{copy.saved}</p>}
    </div>
    <ul className="space-y-2 rounded-xl border border-line bg-white p-5">
      {copy.rules.map((rule) => <li key={rule}>{rule}</li>)}
    </ul>
  </section>;
}
