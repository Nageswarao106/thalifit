"use client";

import { Alert, Badge } from "./ui";
import { fmt } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Targets } from "@/lib/types";

export function TargetsCard({ targets }: { targets: Targets }) {
  const { t } = useI18n();
  const bmiTone = { underweight: "amber", normal: "green", overweight: "amber", obese: "rose" } as const;
  const cells = [
    { label: t("common.calories"), value: `${fmt(targets.calories)}`, unit: t("common.kcal"), cls: "text-slate-900" },
    { label: t("common.protein"), value: `${targets.protein}`, unit: "g", cls: "text-sky-700" },
    { label: t("common.fiber"), value: `${targets.fiber}`, unit: "g", cls: "text-lime-700" },
    { label: t("common.water"), value: `${(targets.waterMl / 1000).toFixed(1)}`, unit: "L", cls: "text-cyan-700" },
  ];
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.label} className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
            <p className="text-xs font-semibold text-slate-500">{c.label}</p>
            <p className={`mt-1 text-2xl font-extrabold ${c.cls}`}>
              {c.value} <span className="text-xs font-semibold text-slate-500">{c.unit}</span>
            </p>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
        <span>
          {t("common.carbs")} {targets.carbs} g · {t("common.fat")} {targets.fat} g
        </span>
        <span aria-hidden>·</span>
        <span>
          {t("tg.bmi")}: <strong>{targets.bmi}</strong> <Badge tone={bmiTone[targets.bmiCategory]}>{t(`bmi.${targets.bmiCategory}` as DictKey)}</Badge>
        </span>
        {targets.expectedWeeklyChangeKg !== 0 && (
          <>
            <span aria-hidden>·</span>
            <span>
              {t("tg.expected")}: <strong>{targets.expectedWeeklyChangeKg > 0 ? "+" : ""}{targets.expectedWeeklyChangeKg}</strong> {t("tg.perWeek")}
            </span>
          </>
        )}
      </div>
      {targets.warnings
        .filter((w) => w !== "SENIOR_PROTEIN_MIN")
        .map((w) => (
          <Alert key={w} tone={w === "MEDICAL_SUPERVISION" ? "warn" : "info"}>
            {t(`warn.${w}` as DictKey)}
          </Alert>
        ))}
    </div>
  );
}
