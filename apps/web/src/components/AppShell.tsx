"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Logo } from "./Logo";
import { Spinner } from "./ui";
import { useLogout, useMe } from "@/lib/hooks";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";

const NAV: { href: string; label: DictKey; icon: string; mobile?: boolean }[] = [
  { href: "/dashboard", label: "nav.dashboard", icon: "M3 12l9-9 9 9M5 10v10h14V10", mobile: true },
  { href: "/plan", label: "nav.plan", icon: "M4 5h16M4 12h16M4 19h10", mobile: true },
  { href: "/diary", label: "nav.diary", icon: "M6 3h12v18H6zM9 7h6M9 11h6M9 15h4", mobile: true },
  { href: "/workouts", label: "nav.workouts", icon: "M4 12h2m12 0h2M7 8v8m10-8v8M7 12h10", mobile: true },
  { href: "/progress", label: "nav.progress", icon: "M4 19l5-6 4 3 7-9", mobile: true },
  { href: "/foods", label: "nav.foods", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4" },
  { href: "/settings", label: "nav.settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" },
];

function Icon({ d }: { d: string }) {
  return (
    <svg className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const me = useMe();
  const logout = useLogout();

  useEffect(() => {
    if (me.data && !me.data.onboarded) router.replace("/onboarding");
  }, [me.data, router]);

  if (me.isLoading || (me.data && !me.data.onboarded)) {
    return (
      <div className="flex min-h-screen items-center justify-center text-brand-600">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  const active = (href: string) => path === href || path.startsWith(`${href}/`);
  return (
    <div className="min-h-screen lg:flex">
      <aside className="no-print sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-5 lg:flex">
        <Logo href="/dashboard" />
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Main">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${active(n.href) ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              <Icon d={n.icon} />
              {t(n.label)}
            </Link>
          ))}
        </nav>
        <div className="space-y-3 border-t border-slate-100 pt-4">
          <LanguageToggle />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{me.data?.name || "—"}</p>
              <p className="truncate text-xs text-slate-500">{me.data?.email ?? me.data?.phone}</p>
            </div>
            <button onClick={() => logout.mutate()} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 hover:text-rose-600">
              {t("common.signOut")}
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <Logo href="/dashboard" />
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <Link href="/settings" aria-label={t("nav.settings")} className="rounded-xl p-2 text-slate-600 hover:bg-slate-100">
              <Icon d={NAV[6]!.icon} />
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:pb-10 lg:pt-8">{children}</main>
      </div>

      <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Main">
        {NAV.filter((n) => n.mobile).map((n) => (
          <Link key={n.href} href={n.href} aria-current={active(n.href) ? "page" : undefined} className={`flex flex-col items-center gap-0.5 py-2 text-[10.5px] font-semibold ${active(n.href) ? "text-brand-700" : "text-slate-500"}`}>
            <Icon d={n.icon} />
            <span className="max-w-full truncate px-1">{t(n.label)}</span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
