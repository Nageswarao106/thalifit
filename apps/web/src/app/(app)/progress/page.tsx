"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button, Card, EmptyState, Field, Input, PageHeader, Skeleton, useToast } from "@/components/ui";
import { WeightChart } from "@/components/WeightChart";
import { api, errorMessage } from "@/lib/api";
import { addDays, fmt, prettyDate, todayLocal } from "@/lib/format";
import { qk, useCheckins, useMetrics, useProfile, useSummary } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

function Stat({ label, value, tone = "text-slate-900" }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-card">
      <p className="text-xs font-semibold text-slate-500">{label}</p>
      <p className={`mt-1 text-xl font-extrabold ${tone}`}>{value}</p>
    </div>
  );
}

const signed = (n: number | null) => (n === null ? "–" : `${n > 0 ? "+" : ""}${n} kg`);

export default function ProgressPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const profile = useProfile();
  const today = todayLocal(profile.data?.profile?.timezone);
  const from = addDays(today, -120);
  const summary = useSummary(today);
  const metrics = useMetrics(from, today);
  const checkins = useCheckins(addDays(today, -13), today);
  const [form, setForm] = useState({ date: today, weightKg: "", waistCm: "", hipCm: "", chestCm: "" });

  const save = useMutation({
    mutationFn: () => {
      const body = Object.fromEntries(
        Object.entries({ weightKg: form.weightKg, waistCm: form.waistCm, hipCm: form.hipCm, chestCm: form.chestCm })
          .filter(([, v]) => v !== "")
          .map(([k, v]) => [k, Number(v)]),
      );
      return api(`/v1/progress/metrics/${form.date}`, { method: "PUT", body });
    },
    onSuccess: () => {
      setForm({ ...form, weightKg: "", waistCm: "", hipCm: "", chestCm: "" });
      toast(t("common.saved"));
      void qc.invalidateQueries({ queryKey: ["metrics"] });
      void qc.invalidateQueries({ queryKey: ["progress-summary"] });
      void qc.invalidateQueries({ queryKey: qk.profile });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });

  const s = summary.data;
  const raw = (metrics.data ?? []).filter((m) => m.weightKg !== null).map((m) => ({ date: m.date, weightKg: m.weightKg! }));
  const toGo = s?.latest && s.targetWeightKg ? Math.round((s.latest.weightKg - s.targetWeightKg) * 10) / 10 : null;

  return (
    <div className="space-y-6">
      <PageHeader title={t("pr.title")} />
      {summary.isLoading ? (
        <Skeleton className="h-24" />
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <Stat label={t("pr.weight")} value={s?.latest ? `${s.latest.weightKg} kg` : "–"} />
          <Stat label={t("pr.change7")} value={signed(s?.change7dKg ?? null)} tone={(s?.change7dKg ?? 0) <= 0 ? "text-brand-700" : "text-amber-700"} />
          <Stat label={t("pr.change30")} value={signed(s?.change30dKg ?? null)} tone={(s?.change30dKg ?? 0) <= 0 ? "text-brand-700" : "text-amber-700"} />
          <Stat label={t("pr.total")} value={signed(s?.totalChangeKg ?? null)} />
          <Stat label={toGo !== null ? t("pr.toGo") : "BMI"} value={toGo !== null ? `${Math.abs(toGo)} kg` : s?.bmi ? String(s.bmi) : "–"} tone="text-violet-700" />
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <Card className="p-4 lg:col-span-8">
          <h2 className="mb-2 font-bold text-slate-900">
            {t("pr.weight")} <span className="text-xs font-semibold text-brand-600">— {t("pr.trend")}</span>
          </h2>
          {raw.length >= 2 && s ? <WeightChart raw={raw} trend={s.trend} target={s.targetWeightKg} label={t("pr.weight")} /> : <EmptyState icon={<div className="text-4xl">⚖️</div>} title={t("pr.noData")} />}
        </Card>

        <Card className="p-4 lg:col-span-4">
          <h2 className="mb-3 font-bold text-slate-900">{t("pr.logMeasurements")}</h2>
          <form
            className="space-y-3"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              save.mutate();
            }}
          >
            <Field label="Date" htmlFor="m-date">
              <Input id="m-date" type="date" max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </Field>
            {(
              [
                ["weightKg", t("f.weight")],
                ["waistCm", t("pr.waist")],
                ["hipCm", t("pr.hip")],
                ["chestCm", t("pr.chest")],
              ] as const
            ).map(([k, label]) => (
              <Field key={k} label={label} htmlFor={`m-${k}`}>
                <Input id={`m-${k}`} inputMode="decimal" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value.replace(/[^\d.]/g, "") })} />
              </Field>
            ))}
            <Button type="submit" className="w-full" loading={save.isPending} disabled={!form.weightKg && !form.waistCm && !form.hipCm && !form.chestCm}>
              {t("common.save")}
            </Button>
          </form>
        </Card>
      </div>

      <Card className="overflow-hidden">
        <h2 className="border-b border-slate-100 px-4 py-3 font-bold text-slate-900">{t("pr.history")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-semibold">Date</th>
                <th className="px-4 py-2 font-semibold">{t("common.water")}</th>
                <th className="px-4 py-2 font-semibold">{t("common.steps")}</th>
                <th className="px-4 py-2 font-semibold">{t("pr.weight")}</th>
                <th className="px-4 py-2 font-semibold">{t("pr.waist")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Array.from({ length: 14 }, (_, i) => addDays(today, -i)).map((d) => {
                const c = checkins.data?.find((x) => x.date === d);
                const m = metrics.data?.find((x) => x.date === d);
                return (
                  <tr key={d}>
                    <td className="whitespace-nowrap px-4 py-2 font-medium text-slate-700">{prettyDate(d, locale)}</td>
                    <td className="px-4 py-2">{c?.waterMl ? `${(c.waterMl / 1000).toFixed(2)} L` : "–"}</td>
                    <td className="px-4 py-2">{c?.steps ? fmt(c.steps) : "–"}</td>
                    <td className="px-4 py-2 font-semibold">{m?.weightKg ? `${m.weightKg} kg` : "–"}</td>
                    <td className="px-4 py-2">{m?.waistCm ? `${m.waistCm} cm` : "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
