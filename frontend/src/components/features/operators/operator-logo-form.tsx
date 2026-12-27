"use client";

import { useState } from "react";
import Image from "next/image";
import { BaseButton } from "@/components/base/base-button";
import { deleteOperatorLogo, uploadOperatorLogo } from "@/services/operator-service";
import type { Operator } from "@/types/management";
import { safeMediaUrl } from "@/utils/station-media";
import { errorMessage } from "@/utils/form-errors";

export function OperatorLogoForm({ operator, onSaved }: { operator: Operator; onSaved?: () => void }) {
  const [url, setUrl] = useState(operator.logo_url);
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  async function change(remove: boolean) {
    if (busy || (!remove && !file)) return;
    setBusy(true);
    setMessage("");
    try {
      const result = remove ? await deleteOperatorLogo(operator.id) : await uploadOperatorLogo(operator.id, file!);
      setUrl(result.logo_url);
      setFile(undefined);
      setFailed(false);
      setMessage(remove ? "Đã xóa logo." : "Đã cập nhật logo.");
      onSaved?.();
    } catch (error) {
      setFailed(true);
      setMessage(errorMessage(error));
    } finally { setBusy(false); }
  }

  return <section className="grid gap-3">
    <h3 className="font-semibold">Logo đơn vị vận hành</h3>
    {safeMediaUrl(url) ? <Image src={url!} alt="Logo hiện tại" width={96} height={96} unoptimized className="size-24 rounded-full border border-line bg-white object-contain" />
      : <p className="text-sm text-muted">Chưa có logo.</p>}
    <label className="grid gap-2 text-sm">Chọn ảnh JPEG, PNG hoặc WebP (tối đa 5 MB)
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => {
        const selected = event.target.files?.[0];
        if (selected && (selected.size > 5 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(selected.type))) {
          setFailed(true); setMessage("Ảnh không hợp lệ."); setFile(undefined); event.target.value = ""; return;
        }
        setFile(selected); setMessage("");
      }} />
    </label>
    <div className="flex flex-wrap gap-2">
      <BaseButton disabled={busy || !file} onClick={() => void change(false)}>{busy ? "Đang xử lý…" : "Tải lên / thay thế"}</BaseButton>
      <BaseButton variant="danger" disabled={busy || !url} onClick={() => void change(true)}>Xóa logo</BaseButton>
    </div>
    {message && <p role={failed ? "alert" : "status"} className="text-sm">{message}</p>}
  </section>;
}
