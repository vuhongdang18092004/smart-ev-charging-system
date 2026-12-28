"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BaseButton } from "@/components/base/base-button";
import { ThemeToggle } from "@/components/base/theme-toggle";
import { BLOG_COPY, BLOG_ROUTE } from "@/constants/blog";
import { COPY, ROUTES } from "@/constants/management";
import { WEB_AUTH_COPY, WEB_AUTH_ROUTES, WEB_ROLE } from "@/constants/web-auth";
import { webAuth } from "@/services/web-auth-service";
import type { ManagementShellProps } from "@/types/web-auth";

import {
  VEHICLE_INFO_COPY,
  VEHICLE_INFO_ROUTE,
} from "@/constants/vehicle-info";

import { VIP_COPY, VIP_ROUTES } from "@/constants/vip";

const navigation = [
  { href: ROUTES.dashboard, label: COPY.dashboard },
  { href: VIP_ROUTES.config, label: VIP_COPY.config },
  { href: VIP_ROUTES.payments, label: VIP_COPY.payments },
  { href: VEHICLE_INFO_ROUTE, label: VEHICLE_INFO_COPY.title },
  { href: BLOG_ROUTE, label: BLOG_COPY.title },
  { href: ROUTES.stations, label: COPY.stations },
  { href: ROUTES.brands, label: COPY.brands },
  { href: ROUTES.connectorTypes, label: COPY.connectorTypes },
  { href: ROUTES.operators, label: COPY.operators },
];

export function ManagementShell({ children, user }: ManagementShellProps) {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const pathname = usePathname();
  const links =
    user.role === WEB_ROLE.admin
      ? navigation
      : navigation.filter((item) =>
          [ROUTES.dashboard, ROUTES.stations, ROUTES.brands, VEHICLE_INFO_ROUTE, BLOG_ROUTE].some(
            (href) => href === item.href,
          ),
        );

  async function signOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      await webAuth("logout");
      window.location.replace(WEB_AUTH_ROUTES.login);
    } catch {
      setSignOutError(true);
      setSigningOut(false);
    }
  }

  return (
    <div className="management-workspace min-h-screen bg-workspace text-ink md:grid md:grid-cols-[16.5rem_minmax(0,1fr)]">
      <aside className="flex flex-col border-b border-white/10 bg-sidebar px-5 py-6 text-white md:sticky md:top-0 md:h-dvh md:overflow-y-auto md:border-r md:border-b-0">
        <div className="mb-7 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand shadow-lg shadow-emerald-950/40 ring-1 ring-white/15"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="size-5 text-on-brand"
              >
                <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
              </svg>
            </span>
            <div>
              <p className="text-base font-bold tracking-tight text-white">
                {COPY.app}
              </p>
              <p className="text-xs text-slate-400">{COPY.subtitle}</p>
            </div>
          </div>
        </div>
        <nav
          aria-label={COPY.overview}
          className="grid grid-cols-2 gap-1.5 md:grid-cols-1 md:pb-4"
        >
          {user.role === WEB_ROLE.operator && <Link href="/operator-profile" className="rounded-xl px-3.5 py-2.5 text-sm text-slate-300 hover:text-white">Hồ sơ đơn vị</Link>}
          {links.map(({ href, label }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm transition-all focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                  active
                    ? "bg-emerald-500/15 font-semibold text-emerald-300 ring-1 ring-emerald-400/30"
                    : "text-slate-300 hover:bg-white/8 hover:text-white"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`size-1.5 rounded-full transition-colors ${
                    active ? "bg-emerald-400" : "bg-slate-600"
                  }`}
                />
                <span className="min-w-0 break-words">{label}</span>
              </Link>
            );
          })}
        </nav>
        <div className="mt-6 grid gap-3 border-t border-white/10 pt-4 md:mt-auto">
          <div className="flex items-center gap-3 rounded-xl bg-white/5 px-3 py-2.5">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-500/20 text-xs font-bold text-emerald-300"
            >
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">
                {user.name}
              </p>
              <p className="truncate text-xs text-slate-400">
                {user.role === WEB_ROLE.admin ? "Admin" : "Operator"}
              </p>
            </div>
          </div>
          <div className="justify-self-start">
            <ThemeToggle compact />
          </div>
          <BaseButton
            variant="ghost"
            className="w-full justify-start border border-white/10! bg-white/5! text-slate-200! hover:bg-white/12! hover:text-white!"
            onClick={() => void signOut()}
            disabled={signingOut}
          >
            {COPY.signOut}
          </BaseButton>
          {signOutError && (
            <p role="alert" className="text-xs text-red-300">
              {WEB_AUTH_COPY.signOutFailed}
            </p>
          )}
        </div>
      </aside>
      <main className="min-w-0 flex flex-col">
        <div className="mx-auto w-full max-w-7xl flex-1 px-5 py-7 lg:px-9 lg:py-9">
          {children}
        </div>
      </main>
    </div>
  );
}
