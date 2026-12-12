"use client";

import {
  useWebTheme,
  type ThemePreference,
} from "@/providers/theme-provider";

const OPTIONS: readonly {
  value: ThemePreference;
  label: string;
  short: string;
}[] = [
  { value: "light", label: "Giao diện sáng", short: "Sáng" },
  { value: "dark", label: "Giao diện tối", short: "Tối" },
  { value: "system", label: "Theo hệ thống", short: "Hệ thống" },
];

function ThemeIcon({ value }: { value: ThemePreference }) {
  if (value === "light") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3.5"
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
    );
  }
  if (value === "dark") {
    return (
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-3.5"
      >
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5"
    >
      <rect width="20" height="14" x="2" y="3" rx="2" />
      <path d="M8 21h8M12 17v4" />
    </svg>
  );
}

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { preference, setPreference } = useWebTheme();

  return (
    <div
      role="group"
      aria-label="Chọn giao diện sáng hoặc tối"
      className="inline-flex items-center gap-0.5 rounded-xl border border-line bg-surface-muted p-1"
    >
      {OPTIONS.map((option) => {
        const active = preference === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-label={option.label}
            aria-pressed={active}
            title={option.label}
            onClick={() => setPreference(option.value)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
              active
                ? "bg-surface text-ink shadow-xs ring-1 ring-line"
                : "text-muted hover:text-ink"
            }`}
          >
            <ThemeIcon value={option.value} />
            {(!compact || active) && <span>{option.short}</span>}
          </button>
        );
      })}
    </div>
  );
}
