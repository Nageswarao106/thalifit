"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { addDays, dayIndexOf, mondayOf, prettyDate, todayLocal } from "@/lib/format";
import { qk, useProfile, useWorkouts } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Exercise, WorkoutDay, WorkoutPlan } from "@/lib/types";

const ICONS: Record<string, string> = { press: "🏋️", pull: "🚣", shoulder: "🤸", arms: "💪", squat: "🦵", deadlift: "🍑", core: "🧘‍♂️", cardio: "🚶", yoga: "🧘" };

function ExerciseRow({ ex, date, done, onToggle }: { ex: Exercise; date: string; done: boolean; onToggle: (v: boolean) => void }) {
  const { t, pick } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [form, setForm] = useState({ sets: ex.sets, reps: ex.reps, load: ex.load });
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api<{ plan: WorkoutPlan }>(`/v1/workouts/exercises/${ex.id}`, { method: "PATCH", body }),
    onSuccess: (r) => {
      qc.setQueryData(qk.workouts, r.plan);
      void qc.invalidateQueries({ queryKey: ["today"] });
      setEdit(false);
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  const del = useMutation({
    mutationFn: () => api<{ plan: WorkoutPlan }>(`/v1/workouts/exercises/${ex.id}`, { method: "DELETE" }),
    onSuccess: (r) => qc.setQueryData(qk.workouts, r.plan),
    onError: (e) => toast(errorMessage(e), "error"),
  });
  return (
    <li className={`flex items-start gap-3 rounded-2xl border p-3 ${done ? "border-brand-200 bg-brand-50/60" : "border-slate-200 bg-white"}`}>
      <input type="checkbox" aria-label={`${ex.name} ${date}`} className="mt-2 h-4 w-4 accent-brand-600" checked={done} onChange={(e) => onToggle(e.target.checked)} />
      <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-lg" aria-hidden>
        {ICONS[ex.icon] ?? "🏋️"}
      </span>
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-bold ${done ? "text-slate-400 line-through" : "text-slate-900"}`}>{pick(ex.name, ex.nameHi)}</p>
        {ex.note && <p className="text-xs text-slate-500">{ex.note}</p>}
        {edit ? (
          <div className="mt-2 grid grid-cols-3 gap-2">
            <Input aria-label={t("wo.sets")} inputMode="numeric" value={form.sets} onChange={(e) => setForm({ ...form, sets: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
            <Input aria-label={t("wo.reps")} value={form.reps} maxLength={20} onChange={(e) => setForm({ ...form, reps: e.target.value })} />
            <Input aria-label={t("wo.load")} value={form.load} maxLength={60} onChange={(e) => setForm({ ...form, load: e.target.value })} />
            <div className="col-span-3 flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => setEdit(false)}>
                {t("common.cancel")}
              </Button>
              <Button size="sm" loading={save.isPending} onClick={() => save.mutate(form)}>
                {t("common.save")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
            <Badge>{ex.sets} × {ex.reps}</Badge>
            <Badge tone="violet">{ex.load}</Badge>
            <button className="font-semibold text-slate-500 hover:text-slate-800" onClick={() => setEdit(true)}>
              {t("common.edit")}
            </button>
            <button className="font-semibold text-slate-400 hover:text-rose-600" onClick={() => del.mutate()}>
              {t("common.delete")}
            </button>
          </div>
        )}
      </div>
    </li>
  );
}

export default function WorkoutsPage() {
  const { t, days, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const profile = useProfile();
  const today = todayLocal(profile.data?.profile?.timezone);
  const [day, setDay] = useState(() => dayIndexOf(today));
  const [adding, setAdding] = useState(false);
  const [newEx, setNewEx] = useState({ name: "", sets: 3, reps: "10-12", load: "Bodyweight", icon: "press" });
  const workouts = useWorkouts();
  const date = addDays(mondayOf(today), day);
  const log = useQuery({
    queryKey: ["workout-log", date],
    queryFn: () => api<{ workout: WorkoutDay | null }>(`/v1/today?date=${date}`).then((r) => r.workout),
  });
  const [pendingDone, setPendingDone] = useState<Record<string, boolean>>({});
  const doneIds = new Set(log.data?.exercises.filter((e) => e.done).map((e) => e.id));
  const isDone = (id: string) => pendingDone[id] ?? doneIds.has(id);

  const regen = useMutation({
    mutationFn: () => api<{ plan: WorkoutPlan }>("/v1/workouts/generate", { method: "POST" }),
    onSuccess: (r) => {
      qc.setQueryData(qk.workouts, r.plan);
      void qc.invalidateQueries({ queryKey: ["workout-log"] });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  const toggle = useMutation({
    mutationFn: (v: { id: string; completed: boolean }) => api("/v1/workouts/log", { method: "PUT", body: { date, exerciseId: v.id, completed: v.completed } }),
    onMutate: async (v) => {
      const key = ["workout-log", date];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<WorkoutDay | null>(key);
      if (prev) qc.setQueryData<WorkoutDay>(key, { ...prev, exercises: prev.exercises.map((e) => (e.id === v.id ? { ...e, done: v.completed } : e)) });
      return { prev };
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(["workout-log", date], ctx.prev);
      toast(errorMessage(e), "error");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["workout-log", date] });
      void qc.invalidateQueries({ queryKey: ["today"] });
    },
  });
  const add = useMutation({
    mutationFn: () => api<{ plan: WorkoutPlan }>("/v1/workouts/exercises", { method: "POST", body: { ...newEx, dayIndex: day } }),
    onSuccess: (r) => {
      qc.setQueryData(qk.workouts, r.plan);
      setAdding(false);
      setNewEx({ ...newEx, name: "" });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });

  const plan = workouts.data;
  const wd = plan?.days.find((d) => d.dayIndex === day);

  return (
    <div>
      <PageHeader
        title={t("wo.title")}
        subtitle={plan ? `${t(`ws.${plan.setting}` as DictKey)} · ${t(`exp.${plan.experience}` as DictKey)}` : undefined}
        actions={
          <Button variant="dark" size="sm" loading={regen.isPending} onClick={() => regen.mutate()}>
            ↻ {t("wo.regenerate")}
          </Button>
        }
      />
      {workouts.isLoading ? (
        <Skeleton className="h-64" />
      ) : !plan ? (
        <Card>
          <EmptyState icon={<div className="text-4xl">🏋️</div>} title={t("wo.empty")} action={<Button loading={regen.isPending} onClick={() => regen.mutate()}>{t("wo.regenerate")}</Button>} />
        </Card>
      ) : (
        <>
          <nav className="mb-4 flex gap-2 overflow-x-auto pb-1">
            {plan.days.map((d) => (
              <button
                key={d.dayIndex}
                onClick={() => setDay(d.dayIndex)}
                className={`min-w-[92px] flex-shrink-0 rounded-2xl border px-3 py-2 text-left ${d.dayIndex === day ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}
              >
                <p className="text-sm font-bold">{days[d.dayIndex]}</p>
                <p className={`text-[11px] ${d.dayIndex === day ? "text-brand-300" : "text-slate-500"}`}>{t(`kind.${d.kind}` as DictKey)}</p>
              </button>
            ))}
          </nav>
          {wd && (
            <Card className="p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-bold text-slate-900">{t(`focus.${wd.focus}` as DictKey)}</h2>
                  <p className="text-xs text-slate-500">
                    {t("wo.markFor")} {prettyDate(date, locale)}
                  </p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
                  + {t("wo.addExercise")}
                </Button>
              </div>
              {wd.exercises.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">{t("dash.restDay")}</p>
              ) : (
                <ul className="space-y-2">
                  {wd.exercises.map((ex) => (
                    <ExerciseRow
                      key={ex.id}
                      ex={ex}
                      date={date}
                      done={isDone(ex.id)}
                      onToggle={(v) => {
                        setPendingDone((p) => ({ ...p, [ex.id]: v }));
                        toggle.mutate({ id: ex.id, completed: v }, { onSettled: () => setPendingDone(({ [ex.id]: _drop, ...rest }) => rest) });
                      }}
                    />
                  ))}
                </ul>
              )}
            </Card>
          )}
        </>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title={t("wo.addExercise")}>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            add.mutate();
          }}
        >
          <Field label={t("food.name")} htmlFor="ex-name">
            <Input id="ex-name" required maxLength={80} value={newEx.name} onChange={(e) => setNewEx({ ...newEx, name: e.target.value })} placeholder="Push-ups" />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <Field label={t("wo.sets")}>
              <Input inputMode="numeric" value={newEx.sets} onChange={(e) => setNewEx({ ...newEx, sets: Number(e.target.value.replace(/\D/g, "")) || 1 })} />
            </Field>
            <Field label={t("wo.reps")}>
              <Input value={newEx.reps} maxLength={20} onChange={(e) => setNewEx({ ...newEx, reps: e.target.value })} />
            </Field>
            <Field label={t("wo.load")}>
              <Input value={newEx.load} maxLength={60} onChange={(e) => setNewEx({ ...newEx, load: e.target.value })} />
            </Field>
          </div>
          <Select aria-label="icon" value={newEx.icon} onChange={(e) => setNewEx({ ...newEx, icon: e.target.value })}>
            {Object.entries(ICONS).map(([k, v]) => (
              <option key={k} value={k}>
                {v} {k}
              </option>
            ))}
          </Select>
          <Button type="submit" className="w-full" loading={add.isPending} disabled={!newEx.name.trim()}>
            {t("common.add")}
          </Button>
        </form>
      </Modal>
    </div>
  );
}
