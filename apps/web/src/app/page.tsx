"use client";

import Link from "next/link";
import { Logo } from "@/components/Logo";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";

const FEATURES: { icon: string; t: DictKey; d: DictKey }[] = [
  { icon: "🍛", t: "landing.f1.t", d: "landing.f1.d" },
  { icon: "🪔", t: "landing.f2.t", d: "landing.f2.d" },
  { icon: "📊", t: "landing.f3.t", d: "landing.f3.d" },
  { icon: "🏋️", t: "landing.f4.t", d: "landing.f4.d" },
];

const SAMPLE = [
  { slot: "slot.breakfast" as const, name: "Moong dal chilla + curd", kcal: 386, p: 21 },
  { slot: "slot.lunch" as const, name: "Rajma chawal + kachumber", kcal: 612, p: 22 },
  { slot: "slot.snack" as const, name: "Roasted chana + chai", kcal: 144, p: 8 },
  { slot: "slot.dinner" as const, name: "Paneer tikka, 2 roti, broccoli", kcal: 520, p: 39 },
];

export default function Landing() {
  const { t } = useI18n();
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
        <Logo />
        <nav className="flex items-center gap-2 sm:gap-3">
          <LanguageToggle className="hidden sm:inline-flex" />
          <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100">
            {t("landing.login")}
          </Link>
          <Link href="/signup" className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white hover:bg-slate-800">
            {t("landing.cta")}
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-8 sm:px-6 lg:grid-cols-2 lg:pt-16">
          <div>
            <p className="mb-4 inline-flex rounded-full bg-brand-50 px-3 py-1 text-xs font-bold uppercase tracking-wide text-brand-700">{t("brand.tagline")}</p>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-slate-900 sm:text-5xl">{t("landing.hero")}</h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600">{t("landing.sub")}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="rounded-2xl bg-brand-600 px-6 py-3.5 text-base font-bold text-white shadow-lg shadow-brand-600/20 hover:bg-brand-700">
                {t("landing.cta")}
              </Link>
              <span className="text-sm text-slate-500">{t("landing.free")}</span>
            </div>
            <LanguageToggle className="mt-6 sm:hidden" />
          </div>

          <div className="relative">
            <div className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-gradient-to-br from-brand-100 via-amber-50 to-white" aria-hidden />
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-slate-500">{t("dash.todayMeals")}</p>
                  <p className="text-lg font-extrabold text-slate-900">1,662 / 1,850 {t("common.kcal")}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-semibold text-slate-500">{t("common.protein")}</p>
                  <p className="text-lg font-extrabold text-sky-700">90 g</p>
                </div>
              </div>
              <div className="mb-4 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[90%] rounded-full bg-brand-500" />
              </div>
              <ul className="divide-y divide-slate-100">
                {SAMPLE.map((m) => (
                  <li key={m.slot} className="flex items-center justify-between py-3">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{t(m.slot)}</p>
                      <p className="text-sm font-semibold text-slate-800">{m.name}</p>
                    </div>
                    <p className="text-right text-xs font-semibold text-slate-500">
                      {m.kcal} kcal
                      <br />
                      <span className="text-sky-700">{m.p} g P</span>
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="border-y border-slate-100 bg-slate-50">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
            {FEATURES.map((f) => (
              <div key={f.t} className="rounded-2xl bg-white p-5 shadow-card">
                <div className="mb-3 text-3xl" aria-hidden>
                  {f.icon}
                </div>
                <h2 className="font-bold text-slate-900">{t(f.t)}</h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{t(f.d)}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6">
          <h2 className="text-center text-2xl font-extrabold text-slate-900">{t("landing.how")}</h2>
          <ol className="mt-8 grid gap-5 sm:grid-cols-3">
            {(["landing.s1", "landing.s2", "landing.s3"] as const).map((k, i) => (
              <li key={k} className="rounded-2xl border border-slate-200 p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">{i + 1}</span>
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{t(k)}</p>
              </li>
            ))}
          </ol>
          <div className="mt-10 text-center">
            <Link href="/signup" className="inline-flex rounded-2xl bg-slate-900 px-6 py-3 font-bold text-white hover:bg-slate-800">
              {t("landing.cta")}
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="max-w-2xl text-xs leading-relaxed">{t("common.disclaimer")}</p>
          <div className="flex gap-4">
            <Link href="/privacy" className="hover:text-slate-800">
              {t("auth.privacy")}
            </Link>
            <Link href="/terms" className="hover:text-slate-800">
              {t("auth.terms")}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
