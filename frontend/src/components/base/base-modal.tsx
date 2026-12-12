"use client";

import { useEffect, useId, useRef } from "react";
import { UI_LABELS } from "@/constants/ui-labels";
import type { BaseModalProps } from "@/types/base-components";
import { BaseButton } from "./base-button";

export function BaseModal({
  open,
  title,
  children,
  onClose,
  wide,
}: BaseModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={`m-auto max-h-[90dvh] w-[calc(100%-2rem)] flex-col overflow-hidden rounded-2xl border border-line bg-surface p-0 text-ink shadow-2xl open:flex backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs ${wide ? "max-w-4xl" : "max-w-lg"}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 py-4 sm:px-6">
        <h2 id={titleId} className="min-w-0 text-lg font-semibold tracking-tight text-ink [overflow-wrap:anywhere]">
          {title}
        </h2>
        <BaseButton size="sm" variant="secondary" className="shrink-0" onClick={onClose}>
          {UI_LABELS.close}
        </BaseButton>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
        {children}
      </div>
    </dialog>
  );
}
