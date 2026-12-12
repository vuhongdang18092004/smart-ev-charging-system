"use client";

import { useId } from "react";
import type { BaseSelectProps } from "@/types/base-components";

export function BaseSelect({
  label,
  options,
  error,
  id,
  className = "",
  "aria-describedby": describedBy,
  "aria-invalid": invalid,
  ...props
}: BaseSelectProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;

  return (
    <div className="grid gap-1.5">
      <label htmlFor={selectId} className="text-sm font-medium text-ink">
        {label}
      </label>
      <select
        {...props}
        id={selectId}
        aria-invalid={error ? true : invalid}
        aria-describedby={
          error ? [describedBy, errorId].filter(Boolean).join(" ") : describedBy
        }
        className={`w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink shadow-2xs transition focus:border-brand focus:outline-none focus:ring-3 focus:ring-brand/15 disabled:cursor-not-allowed disabled:opacity-60 ${
          error ? "border-danger focus:border-danger focus:ring-danger/15" : ""
        } ${className}`}
      >
        {options.map(({ value, label, disabled }) => (
          <option key={value} value={value} disabled={disabled}>
            {label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className="text-xs font-medium text-danger-ink">
          {error}
        </p>
      )}
    </div>
  );
}
