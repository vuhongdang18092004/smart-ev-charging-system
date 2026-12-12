import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{js,jsx,ts,tsx,mdx}"],
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        workspace: "var(--workspace)",
        surface: "var(--surface)",
        "surface-muted": "var(--surface-muted)",
        sidebar: "var(--sidebar)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        line: "var(--line)",
        brand: "var(--brand)",
        "brand-hover": "var(--brand-hover)",
        "on-brand": "var(--on-brand)",
        "brand-soft": "var(--brand-soft)",
        "brand-ink": "var(--brand-ink)",
        danger: "var(--danger)",
        "danger-soft": "var(--danger-soft)",
        "danger-ink": "var(--danger-ink)",
      },
    },
  },
} satisfies Config;
