"use client";

import { UI_LABELS } from "@/constants/ui-labels";
import type { BasePaginationProps } from "@/types/base-components";
import { BaseButton } from "./base-button";

export function BasePagination({
  page,
  pageCount,
  onPageChange,
}: BasePaginationProps) {
  if (pageCount <= 1) return null;

  return (
    <nav
      aria-label={UI_LABELS.pagination}
      className="flex flex-wrap items-center justify-between gap-3 pt-2"
    >
      <span
        aria-live="polite"
        className="rounded-lg bg-surface-muted px-3 py-1.5 text-xs font-medium text-muted"
      >
        {UI_LABELS.pageOf(page, pageCount)}
      </span>
      <div className="flex items-center gap-2">
        <BaseButton
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          {UI_LABELS.previousPage}
        </BaseButton>
        <BaseButton
          size="sm"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          {UI_LABELS.nextPage}
        </BaseButton>
      </div>
    </nav>
  );
}
