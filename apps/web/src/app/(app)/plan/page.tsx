"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Slot } from "@thalifit/core";
import { useState } from "react";
import { FoodSearchModal } from "@/components/FoodSearch";
import { MacroSummary } from "@/components/MacroSummary";
import { Badge, Button, Card, EmptyState, Modal, PageHeader, QtyStepper, Skeleton, useToast } from "@/components/ui";
import { api, download, errorMessage } from "@/lib/api";
import { addDays, dayIndexOf, fmt, mondayOf, prettyDate, todayLocal, unitShort } from "@/lib/format";
import { qk, usePlan, useProfile } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { MealPlan, PlanItem } from "@/lib/types";

export default function PlanPage() {
  const { t, locale, days, pick } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const profile = useProfile();
  const tz = profile.data?.profile?.timezone;
  const [week, setWeek] = useState(() => mondayOf(todayLocal(tz)));
  const [day, setDay] = useState(() => dayIndexOf(todayLocal(tz)));
  const [adding, setAdding] = useState<Slot | null>(null);
  const [confirmRegen, setConfirmRegen] = useState(false);
  const plan = usePlan(week);
  const prefs = profile.data?.profile?.preferences;

  const setPlan = (p: MealPlan | null) => qc.setQueryData(qk.plan(week), p);
  const onErr = (e: unknown) => toast(errorMessage(e), "error");
  const afterChange = () => void qc.invalidateQueries({ queryKey: ["today"] });

  const generate = useMutation({
    mutationFn: () => api<{ plan: MealPlan }>("/v1/plans/generate", { method: "POST", body: { weekStart: week } }),
    onSuccess: (r) => {
      setPlan(r.plan);
      afterChange();
      setConfirmRegen(false);
    },
    onError: onErr,
  });
  const patchItem = useMutation({
    mutationFn: (v: { id: string; qty: number }) => api<{ plan: MealPlan }>(`/v1/plans/items/${v.id}`, { method: "PATCH", body: { qty: v.qty } }),
    onSuccess: (r) => (setPlan(r.plan), afterChange()),
    onError: onErr,
  });
  const delItem = useMutation({
    mutationFn: (id: string) => api<{ plan: MealPlan }>(`/v1/plans/items/${id}`, { method: "DELETE" }),
    onSuccess: (r) => (setPlan(r.plan), afterChange()),
    onError: onErr,
  });
  const swap = useMutation({
    mutationFn: (slot: Slot) => api<{ plan: MealPlan }>(`/v1/plans/${plan.data!.id}/swap`, { method: "POST", body: { dayIndex: day, slot } }),
    onSuccess: (r) => (setPlan(r.plan), afterChange()),
    onError: onErr,
  });

  const p = plan.data;
  const d = p?.days[day];
  const isThisWeek = week === mondayOf(todayLocal(tz));

  return (
    <div>
      <PageHeader
        title={t("plan.title")}
        subtitle={`${t("plan.weekOf")} ${prettyDate(week, locale, { day: "numeric", month: "long", year: "numeric" })}`}
        actions={
          p && (
            <>
              <Button variant="secondary" size="sm" onClick={() => download(`/v1/exports/plan.xlsx?weekStart=${week}`, `ThaliFit-${week}.xlsx`).catch(onErr)}>
                ⬇ {t("plan.excel")}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                🖨 {t("plan.print")}
              </Button>
              <Button variant="dark" size="sm" onClick={() => setConfirmRegen(true)}>
                ↻ {t("plan.regenerate")}
              </Button>
            </>
          )
        }
      />

      <div className="no-print mb-4 flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => setWeek(addDays(week, -7))} aria-label={t("plan.prevWeek")}>
          ←
        </Button>
        <nav className="flex flex-1 gap-2 overflow-x-auto pb-1" aria-label="Days">
          {days.map((name, i) => {
            const dd = p?.days[i];
            const active = i === day;
            return (
              <button
                key={name}
                onClick={() => setDay(i)}
                aria-current={active ? "date" : undefined}
                className={`min-w-[84px] flex-shrink-0 rounded-2xl border px-3 py-2 text-left transition ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-brand-400"}`}
              >
                <div className="flex items-center gap-1 text-sm font-bold">
                  {name} {dd?.isFasting && <span title="vrat">🪔</span>}
                  {isThisWeek && i === dayIndexOf(todayLocal(tz)) && <span className={`ml-auto h-1.5 w-1.5 rounded-full ${active ? "bg-brand-300" : "bg-brand-500"}`} />}
                </div>
                <div className={`text-[11px] font-medium ${active ? "text-brand-300" : "text-slate-500"}`}>{dd ? `${fmt(dd.totals.kcal)} kcal` : prettyDate(addDays(week, i), locale, { day: "numeric", month: "short" })}</div>
              </button>
            );
          })}
        </nav>
        <Button variant="ghost" size="sm" onClick={() => setWeek(addDays(week, 7))} aria-label={t("plan.nextWeek")}>
          →
        </Button>
      </div>

      {plan.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-48" />
        </div>
      ) : !p ? (
        <Card>
          <EmptyState title={t("dash.noPlan")} action={<Button loading={generate.isPending} onClick={() => generate.mutate()}>{t("dash.generate")}</Button>} />
        </Card>
      ) : (
        d && (
          <div className="space-y-4">
            <MacroSummary totals={d.totals} targets={p.targets} />
            {d.meals.map((meal) => (
              <Card key={meal.slot} className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                  <div>
                    <h2 className="text-sm font-bold text-slate-900">{t(`slot.${meal.slot}` as DictKey)}</h2>
                    {meal.templateName && <p className="text-xs text-slate-500">{pick(meal.templateName, meal.templateNameHi)}</p>}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-semibold">
                    <span>{fmt(meal.totals.kcal)} kcal</span>
                    <span className="text-sky-700">{fmt(meal.totals.protein)} g P</span>
                    <span className="text-lime-700">{fmt(meal.totals.fiber)} g fib</span>
                    <span className="no-print flex gap-1">
                      <Button size="sm" variant="ghost" loading={swap.isPending && swap.variables === meal.slot} onClick={() => swap.mutate(meal.slot)}>
                        ⇄ {t("plan.swap")}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setAdding(meal.slot)}>
                        + {t("common.add")}
                      </Button>
                    </span>
                  </div>
                </div>
                <ul className="divide-y divide-slate-100">
                  {meal.items.map((i: PlanItem) => (
                    <li key={i.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-900">{pick(i.name, i.nameHi)}</span>
                          <span className="text-[11px] text-slate-500">
                            {fmt(i.per.kcal)} kcal · {fmt(i.per.protein, 1)} g P {t("food.per")} {i.basis === "piece" ? `1 ${i.pieceName ?? "pc"}` : i.basis.replace("100", "100 ")}
                            {i.booster && (
                              <>
                                {" "}
                                <Badge tone="sky">{t("plan.booster")}</Badge>
                              </>
                            )}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <QtyStepper value={i.qty} step={i.step} unit={unitShort(i.basis, i.pieceName)} label={i.name} onCommit={(qty) => patchItem.mutate({ id: i.id, qty })} />
                        <div className="w-20 text-right text-xs">
                          <p className="font-extrabold text-slate-900">{fmt(i.totals.kcal)} kcal</p>
                          <p className="font-semibold text-sky-700">{fmt(i.totals.protein, 1)} g P</p>
                        </div>
                        <button onClick={() => delItem.mutate(i.id)} aria-label={`${t("common.delete")} ${i.name}`} className="no-print rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                          <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                            <path strokeLinecap="round" d="M6 18 18 6M6 6l12 12" />
                          </svg>
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
            <p className="text-xs text-slate-500">{t("common.disclaimer")}</p>
          </div>
        )
      )}

      <FoodSearchModal
        open={adding !== null}
        onClose={() => setAdding(null)}
        defaultSlot={adding ?? "breakfast"}
        showSlot={false}
        dietType={prefs?.dietType}
        allergies={prefs?.allergies}
        onPick={async (food, qty) => {
          const r = await api<{ plan: MealPlan; warning: string | null }>(`/v1/plans/${p!.id}/items`, { method: "POST", body: { dayIndex: day, slot: adding, foodId: food.id, qty } });
          setPlan(r.plan);
          afterChange();
          if (r.warning) toast("⚠️ This food doesn't match your diet settings.", "error");
        }}
      />

      <Modal open={confirmRegen} onClose={() => setConfirmRegen(false)} title={t("plan.regenerate")}>
        <p className="text-sm text-slate-600">{t("plan.regenerateConfirm")}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmRegen(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant="danger" loading={generate.isPending} onClick={() => generate.mutate()}>
            {t("plan.regenerate")}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
