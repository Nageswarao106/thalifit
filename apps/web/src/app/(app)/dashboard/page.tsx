"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useState } from "react";
import { MacroSummary } from "@/components/MacroSummary";
import { Alert, Badge, Button, Card, EmptyState, Input, ProgressBar, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { fmt, portionLabel, prettyDate, todayLocal } from "@/lib/format";
import { qk, useCheckins, useInvalidateDay, useMe, useProfile, useSummary, useToday } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { PlanMeal, Today } from "@/lib/types";

const GLASS_ML = 250;

function greetingKey(): DictKey {
  const h = new Date().getHours();
  return h < 12 ? "dash.greeting.morning" : h < 17 ? "dash.greeting.afternoon" : "dash.greeting.evening";
}

function MealCard({ meal, date }: { meal: PlanMeal; date: string }) {
  const { t, pick } = useI18n();
  const toast = useToast();
  const invalidate = useInvalidateDay();
  const eatenIds = meal.items.filter((i) => i.eatenEntryId).map((i) => i.eatenEntryId!);
  const allEaten = meal.items.length > 0 && eatenIds.length === meal.items.length;
  const mark = useMutation({
    mutationFn: async () => {
      if (allEaten) {
        for (const id of eatenIds) await api(`/v1/diary/${id}`, { method: "DELETE" });
      } else {
        await api("/v1/diary/from-plan", { method: "POST", body: { date, planItemIds: meal.items.filter((i) => !i.eatenEntryId && i.qty > 0).map((i) => i.id) } });
      }
    },
    onSuccess: () => invalidate(date),
    onError: (e) => toast(errorMessage(e), "error"),
  });
  return (
    <div className={`rounded-2xl border p-4 transition ${allEaten ? "border-brand-200 bg-brand-50/50" : "border-slate-200 bg-white"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-700">{t(`slot.${meal.slot}` as DictKey)}</p>
          <p className="truncate font-semibold text-slate-900">{pick(meal.templateName ?? "", meal.templateNameHi)}</p>
        </div>
        <div className="shrink-0 text-right text-xs font-semibold">
          <p className="text-slate-800">{fmt(meal.totals.kcal)} kcal</p>
          <p className="text-sky-700">{fmt(meal.totals.protein)} g P</p>
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-sm text-slate-600">
        {meal.items.map((i) => (
          <li key={i.id} className="flex justify-between gap-3">
            <span className={`truncate ${i.eatenEntryId ? "text-slate-400 line-through" : ""}`}>{pick(i.name, i.nameHi)}</span>
            <span className="shrink-0 font-semibold text-slate-800">{portionLabel(i.qty, i.basis, i.pieceName, i.gramsPerPiece)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex justify-end">
        <Button size="sm" variant={allEaten ? "secondary" : "primary"} loading={mark.isPending} onClick={() => mark.mutate()}>
          {allEaten ? `✓ ${t("dash.eatenDone")} · ${t("dash.undo")}` : t("dash.markEaten")}
        </Button>
      </div>
    </div>
  );
}

function CheckinCard({ date, waterTarget, stepGoal }: { date: string; waterTarget: number; stepGoal: number }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const checkins = useCheckins(date, date);
  const c = checkins.data?.[0];
  const [steps, setSteps] = useState("");
  useEffect(() => setSteps(c?.steps ? String(c.steps) : ""), [c?.steps]);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/v1/progress/checkins/${date}`, { method: "PUT", body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["checkins"] });
      void qc.invalidateQueries({ queryKey: ["progress-summary"] });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  const water = c?.waterMl ?? 0;
  return (
    <Card className="p-4">
      <h2 className="mb-3 font-bold text-slate-900">{t("dash.checkin")}</h2>
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between text-sm">
            <span className="font-semibold text-slate-700">💧 {t("common.water")}</span>
            <span className="text-xs font-semibold text-slate-500">
              {(water / 1000).toFixed(2)} / {(waterTarget / 1000).toFixed(1)} L
            </span>
          </div>
          <ProgressBar value={water} max={waterTarget} tone="sky" label={t("common.water")} />
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" disabled={water <= 0 || save.isPending} onClick={() => save.mutate({ waterMl: Math.max(0, water - GLASS_ML) })} aria-label="-1 glass">
              −
            </Button>
            <Button size="sm" variant="secondary" className="flex-1" disabled={save.isPending} onClick={() => save.mutate({ waterMl: water + GLASS_ML })}>
              {t("dash.addGlass")} (250 ml)
            </Button>
          </div>
        </div>
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (steps) save.mutate({ steps: Number(steps) });
          }}
        >
          <label className="flex-1 text-sm font-semibold text-slate-700">
            👣 {t("common.steps")} <span className="text-xs font-normal text-slate-500">/ {stepGoal.toLocaleString("en-IN")}</span>
            <Input className="mt-1" inputMode="numeric" value={steps} onChange={(e) => setSteps(e.target.value.replace(/\D/g, ""))} />
          </label>
          <Button size="sm" type="submit" variant="dark" disabled={!steps || save.isPending}>
            {t("common.save")}
          </Button>
        </form>
      </div>
    </Card>
  );
}

function WeighInCard({ date }: { date: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [w, setW] = useState("");
  const save = useMutation({
    mutationFn: () => api(`/v1/progress/metrics/${date}`, { method: "PUT", body: { weightKg: Number(w) } }),
    onSuccess: () => {
      setW("");
      toast(t("common.saved"));
      void qc.invalidateQueries({ queryKey: ["progress-summary"] });
      void qc.invalidateQueries({ queryKey: ["metrics"] });
      void qc.invalidateQueries({ queryKey: qk.profile });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  return (
    <Card className="p-4">
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (Number(w) >= 25) save.mutate();
        }}
      >
        <label className="flex-1 text-sm font-semibold text-slate-700">
          ⚖️ {t("dash.weighIn")} (kg)
          <Input className="mt-1" inputMode="decimal" value={w} onChange={(e) => setW(e.target.value.replace(/[^\d.]/g, ""))} placeholder="72.4" />
        </label>
        <Button size="sm" type="submit" variant="dark" loading={save.isPending} disabled={!(Number(w) >= 25)}>
          {t("common.save")}
        </Button>
      </form>
    </Card>
  );
}

export default function DashboardPage() {
  const { t, locale, pick } = useI18n();
  const toast = useToast();
  const invalidate = useInvalidateDay();
  const qc = useQueryClient();
  const me = useMe();
  const profile = useProfile();
  const date = todayLocal(profile.data?.profile?.timezone);
  const today = useToday(date);
  const summary = useSummary(date);
  const targets = profile.data?.targets;

  const generate = useMutation({
    mutationFn: () => Promise.all([api("/v1/plans/generate", { method: "POST", body: {} }), api("/v1/workouts/generate", { method: "POST" })]),
    onSuccess: () => invalidate(date),
    onError: (e) => toast(errorMessage(e), "error"),
  });
  const toggleEx = useMutation({
    mutationFn: (v: { id: string; completed: boolean }) => api("/v1/workouts/log", { method: "PUT", body: { date, exerciseId: v.id, completed: v.completed } }),
    // Optimistic: tick immediately, roll back if the server rejects it.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: qk.today(date) });
      const prev = qc.getQueryData<Today>(qk.today(date));
      if (prev?.workout) {
        qc.setQueryData<Today>(qk.today(date), {
          ...prev,
          workout: { ...prev.workout, exercises: prev.workout.exercises.map((e) => (e.id === v.id ? { ...e, done: v.completed } : e)) },
        });
      }
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(qk.today(date), ctx.prev);
      toast(errorMessage(e), "error");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: qk.today(date) });
      void qc.invalidateQueries({ queryKey: ["workout-log", date] });
    },
  });

  // Local pending state makes the checkbox flip synchronously on click (server confirms after).
  const [pendingDone, setPendingDone] = useState<Record<string, boolean>>({});
  const toggleExercise = (id: string, completed: boolean) => {
    setPendingDone((p) => ({ ...p, [id]: completed }));
    toggleEx.mutate({ id, completed }, { onSettled: () => setPendingDone(({ [id]: _drop, ...rest }) => rest) });
  };
  const name = me.data?.name?.split(" ")[0] ?? "";
  const workout = today.data?.workout;
  const isDone = (e: { id: string; done?: boolean }) => pendingDone[e.id] ?? !!e.done;
  const doneCount = workout?.exercises.filter(isDone).length ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-slate-500">{prettyDate(date, locale, { weekday: "long", day: "numeric", month: "long" })}</p>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            {t(greetingKey())}
            {name ? `, ${name}` : ""} 🙏
          </h1>
        </div>
        {!!summary.data?.streakDays && (
          <Badge tone="amber">
            🔥 {summary.data.streakDays} {t("dash.streak")}
          </Badge>
        )}
      </div>

      {me.data?.email && !me.data.emailVerified && <Alert tone="warn">{t("dash.verifyEmail")}</Alert>}
      {today.data?.isFasting && <Alert tone="info">🪔 {t("dash.fasting")}</Alert>}

      {targets && today.data ? <MacroSummary totals={today.data.diary.totals} targets={targets} /> : <Skeleton className="h-24" />}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="space-y-3 lg:col-span-7" aria-labelledby="meals-h">
          <div className="flex items-center justify-between">
            <h2 id="meals-h" className="text-lg font-extrabold text-slate-900">
              {t("dash.todayMeals")}
            </h2>
            <Link href="/plan" className="text-sm font-semibold text-brand-700 hover:underline">
              {t("nav.plan")} →
            </Link>
          </div>
          {today.isLoading ? (
            <>
              <Skeleton className="h-32" />
              <Skeleton className="h-32" />
            </>
          ) : today.data?.meals.length ? (
            today.data.meals.map((m) => <MealCard key={m.slot} meal={m} date={date} />)
          ) : (
            <Card>
              <EmptyState title={t("dash.noPlan")} action={<Button loading={generate.isPending} onClick={() => generate.mutate()}>{t("dash.generate")}</Button>} />
            </Card>
          )}
        </section>

        <aside className="space-y-4 lg:col-span-5">
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold text-slate-900">{t("dash.todayWorkout")}</h2>
              {workout && workout.exercises.length > 0 && (
                <span className="text-xs font-semibold text-slate-500">
                  {doneCount}/{workout.exercises.length}
                </span>
              )}
            </div>
            {today.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : !workout || workout.kind === "rest" ? (
              <p className="text-sm text-slate-600">{t("dash.restDay")}</p>
            ) : (
              <>
                <Badge tone="violet">{t(`focus.${workout.focus}` as DictKey)}</Badge>
                <ul className="mt-3 space-y-2">
                  {workout.exercises.map((e) => (
                    <li key={e.id}>
                      <label className="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-slate-50">
                        <input type="checkbox" className="mt-1 h-4 w-4 accent-brand-600" checked={isDone(e)} onChange={(ev) => toggleExercise(e.id, ev.target.checked)} />
                        <span className="min-w-0">
                          <span className={`block text-sm font-semibold ${isDone(e) ? "text-slate-400 line-through" : "text-slate-900"}`}>{pick(e.name, e.nameHi)}</span>
                          <span className="block text-xs text-slate-500">
                            {e.sets} × {e.reps} · {e.load}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
          <CheckinCard date={date} waterTarget={targets?.waterMl ?? 3000} stepGoal={profile.data?.profile?.preferences.stepGoal ?? 8000} />
          <WeighInCard date={date} />
          {targets?.warnings.includes("MEDICAL_SUPERVISION") && <Alert tone="warn">{t("warn.MEDICAL_SUPERVISION")}</Alert>}
        </aside>
      </div>
    </div>
  );
}
