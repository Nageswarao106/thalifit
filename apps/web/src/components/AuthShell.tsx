"use client";

import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { LanguageToggle } from "@/lib/i18n";

export function AuthShell({ title, children, footer }: { title: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-br from-slate-100 via-white to-brand-50">
      <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 py-5">
        <Logo />
        <LanguageToggle />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-4 pb-10">
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
          <h1 className="mb-6 text-2xl font-extrabold tracking-tight text-slate-900">{title}</h1>
          {children}
        </div>
        {footer && <div className="mt-6 text-center text-sm text-slate-600">{footer}</div>}
      </main>
    </div>
  );
}
