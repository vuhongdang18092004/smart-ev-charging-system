"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { BaseButton } from "@/components/base/base-button";
import { BaseInput } from "@/components/base/base-input";
import { mediaUrlSchema } from "@/schemas/media";
import { safeMediaUrl } from "@/utils/station-media";
import { ApiError } from "@/lib/api-error";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxBytes = 5 * 1024 * 1024;
type Mode = "keep" | "file" | "url" | "remove";
export type LogoChange = { kind: "keep" } | { kind: "remove" }
  | { kind: "file"; file: File } | { kind: "url"; url: string };

function validFile(file: File) {
  return imageTypes.includes(file.type) && file.size > 0 && file.size <= maxBytes;
}

export function readLogoChange(form: FormData): LogoChange {
  const mode = form.get("logo_action");
  if (form.get("logo_preview_pending") === "true")
    throw new ApiError("Ảnh logo đang tải. Vui lòng thử lưu lại khi có bản xem trước.", undefined, undefined, undefined);
  if (mode === "remove") return { kind: "remove" };
  if (mode === "invalid") throw new ApiError("Ảnh logo không hợp lệ.", undefined, undefined, undefined);
  if (mode === "file") {
    const file = form.get("logo_file");
    if (!(file instanceof File) || !validFile(file) || form.get("logo_preview_failed") === "true")
      throw new ApiError("Chọn ảnh JPEG, PNG hoặc WebP hợp lệ, tối đa 5 MB.", undefined, undefined, undefined);
    return { kind: "file", file };
  }
  if (mode === "url") {
    const result = mediaUrlSchema.safeParse(form.get("logo_url"));
    if (!result.success || form.get("logo_preview_failed") === "true")
      throw new ApiError("URL logo không hợp lệ hoặc ảnh không tải được.", undefined, undefined, undefined);
    return { kind: "url", url: result.data };
  }
  return { kind: "keep" };
}

export function OperatorLogoFields({ current }: { current?: string | null }) {
  const [mode, setMode] = useState<Mode>("keep");
  const [url, setUrl] = useState("");
  const [filePreview, setFilePreview] = useState("");
  const [failedSource, setFailedSource] = useState("");
  const [loadedSource, setLoadedSource] = useState("");
  const [fileError, setFileError] = useState("");
  const [hasFile, setHasFile] = useState(false);
  const objectUrl = useRef("");
  useEffect(() => () => { if (objectUrl.current) URL.revokeObjectURL(objectUrl.current); }, []);

  const parsedUrl = mediaUrlSchema.safeParse(url);
  const preview = mode === "remove" ? "" : mode === "file" && hasFile ? filePreview
    : mode === "url" && parsedUrl.success ? parsedUrl.data : safeMediaUrl(current) ?? "";
  const previewFailed = !!preview && failedSource === preview;
  const action = mode === "file" && fileError ? "invalid" : mode === "file" && !hasFile ? "keep" : mode === "url" && !url.trim() ? "keep" : mode;
  const pending = (action === "file" || action === "url") && !!preview && !previewFailed && loadedSource !== preview;

  function clearFile() {
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = "";
    setFilePreview("");
    setHasFile(false);
    setFileError("");
  }

  function selectMode(next: Mode) {
    if (next === mode) return;
    clearFile();
    setUrl("");
    setFailedSource("");
    setMode(next);
  }

  return <section className="grid gap-3 rounded-xl border border-line p-3">
    <h3 className="text-sm font-semibold">Logo đơn vị vận hành</h3>
    <input type="hidden" name="logo_action" value={action} />
    <input type="hidden" name="logo_preview_failed" value={String(previewFailed && action !== "keep")} />
    <input type="hidden" name="logo_preview_pending" value={String(pending)} />
    <div className="flex flex-wrap gap-2">
      <BaseButton size="sm" variant={mode === "file" ? "primary" : "secondary"} onClick={() => selectMode("file")}>Upload ảnh</BaseButton>
      <BaseButton size="sm" variant={mode === "url" ? "primary" : "secondary"} onClick={() => selectMode("url")}>Nhập URL</BaseButton>
      {current && <BaseButton size="sm" variant={mode === "remove" ? "danger" : "ghost"} onClick={() => selectMode(mode === "remove" ? "keep" : "remove")}>Xóa logo</BaseButton>}
      {mode !== "keep" && <BaseButton size="sm" variant="ghost" onClick={() => selectMode("keep")}>Giữ logo hiện tại</BaseButton>}
    </div>
    {mode === "file" && <label className="grid gap-2 text-sm">Chọn ảnh JPEG, PNG hoặc WebP (tối đa 5 MB)
      <input type="file" name="logo_file" accept="image/jpeg,image/png,image/webp" onChange={event => {
        clearFile();
        const file = event.target.files?.[0];
        if (!file) return;
        if (!validFile(file)) {
          setFileError("Ảnh không hợp lệ hoặc vượt quá 5 MB.");
          event.target.value = "";
          return;
        }
        objectUrl.current = URL.createObjectURL(file);
        setFilePreview(objectUrl.current);
        setHasFile(true);
        setFailedSource("");
      }} />
    </label>}
    {fileError && <p role="alert" className="text-sm text-danger-ink">{fileError}</p>}
    {mode === "url" && <BaseInput label="URL ảnh trực tiếp" name="logo_url" type="url" maxLength={500}
      value={url} onChange={event => { setUrl(event.target.value); setFailedSource(""); }}
      error={url && !parsedUrl.success ? "Nhập URL HTTP hoặc HTTPS hợp lệ." : undefined} />}
    {mode === "remove" ? <p className="text-sm text-muted">Logo sẽ được xóa khi lưu.</p>
      : preview && !previewFailed ? <Image key={preview} src={preview} alt="Xem trước logo" width={96} height={96}
          unoptimized className="size-24 rounded-full border border-line bg-white object-contain"
          onLoad={() => setLoadedSource(preview)}
          onError={() => setFailedSource(preview)} />
      : previewFailed ? <p role="alert" className="text-sm text-danger-ink">Không tải được ảnh logo.</p>
      : <p className="text-sm text-muted">Chưa có logo để xem trước.</p>}
    {pending && <p role="status" className="text-sm text-muted">Đang tải ảnh xem trước…</p>}
  </section>;
}
