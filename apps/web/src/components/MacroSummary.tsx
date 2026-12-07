"use client";

import type { Macros } from "@thalifit/core";
import { ProgressBar } from "./ui";
import { fmt, pct } from "@/lib/format";
import { useI18n } from "@/lib/i18n";

/** Consumed-vs-target tiles used on Today, Diary and Plan pages. */
export function MacroSummary({ totals, targets }: { totals: Macros; targets: { calories: number; protein: number; fiber: number; carbs?: number; fat?: number } }) {
  const { t } = useI18n();
  const calPct = pct(totals.kcal, targets.calories);
  const tiles = [
    { label: t("common.calories"), v: totals.kcal, max: targets.calories, unit: t("common.kcal"), tone: calPct > 108 ? "rose" : "brand", cls: "text-slate-900" },
    { label: t("common.protein"), v: totals.protein, max: targets.protein, unit: "g", tone: "sky", cls: "text-sky-700" },
    { label: t("common.fiber"), v: totals.fiber, max: targets.fiber, unit: "g", tone: "lime", cls: "text-lime-700" },
  ] as const;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {tiles.map((x) => (
        <div key={x.label} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-card">
          <div className="flex items-baseline justify-between text-xs font-semibold text-slate-500">
            <span>{x.label}</span>
            <span>{pct(x.v, x.max)}%</span>
          </div>
          <p className={`mt-1 text-xl font-extrabold ${x.cls}`}>
            {fmt(x.v, x.unit === "g" ? 0 : 0)} <span className="text-xs font-semibold text-slate-400">/ {fmt(x.max)} {x.unit}</span>
          </p>
          <div className="mt-2">
            <ProgressBar value={x.v} max={x.max} tone={x.tone} label={x.label} />
          </div>
        </div>
      ))}
    </div>
  );
}
