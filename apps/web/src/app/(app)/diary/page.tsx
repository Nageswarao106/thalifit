"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SLOTS } from "@thalifit/core";
import { useState } from "react";
import { FoodSearchModal } from "@/components/FoodSearch";
import { MacroSummary } from "@/components/MacroSummary";
import { Button, Card, EmptyState, Input, PageHeader, QtyStepper, Skeleton, useToast } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { addDays, fmt, prettyDate, todayLocal, unitShort } from "@/lib/format";
import { qk, useInvalidateDay, useProfile } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { DiaryEntry } from "@/lib/types";
import type { Macros } from "@thalifit/core";

type DiaryResp = { date: string; entries: DiaryEntry[]; totals: Macros };

export default function DiaryPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const invalidate = useInvalidateDay();
  const profile = useProfile();
  const today = todayLocal(profile.data?.profile?.timezone);
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  const diary = useQuery({ queryKey: qk.diary(date), queryFn: () => api<DiaryResp>(`/v1/diary?date=${date}`) });
  const prefs = profile.data?.profile?.preferences;
  const targets = profile.data?.targets;

  const sync = (r: DiaryResp) => {
    qc.setQueryData(qk.diary(date), r);
    invalidate(date);
  };
  const patch = useMutation({ mutationFn: (v: { id: string; qty: number }) => api<DiaryResp>(`/v1/diary/${v.id}`, { method: "PATCH", body: { qty: v.qty } }), onSuccess: sync, onError: (e) => toast(errorMessage(e), "error") });
  const del = useMutation({ mutationFn: (id: string) => api<DiaryResp>(`/v1/diary/${id}`, { method: "DELETE" }), onSuccess: sync, onError: (e) => toast(errorMessage(e), "error") });

  return (
    <div>
      <PageHeader
        title={t("diary.title")}
        subtitle={prettyDate(date, locale, { weekday: "long", day: "numeric", month: "long" })}
        actions={<Button onClick={() => setAdding(true)}>+ {t("diary.logFood")}</Button>}
      />
      <div className="mb-4 flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
          ←
        </Button>
        <Input type="date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} className="w-auto" />
        <Button variant="secondary" size="sm" disabled={date >= today} onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
          →
        </Button>
        {date !== today && (
          <Button variant="ghost" size="sm" onClick={() => setDate(today)}>
            {t("common.today")}
          </Button>
        )}
      </div>

      {targets && diary.data && (
        <div className="mb-4">
          <MacroSummary totals={diary.data.totals} targets={targets} />
        </div>
      )}

      {diary.isLoading ? (
        <Skeleton className="h-48" />
      ) : !diary.data?.entries.length ? (
        <Card>
          <EmptyState title={t("diary.empty")} action={<Button onClick={() => setAdding(true)}>+ {t("diary.logFood")}</Button>} />
        </Card>
      ) : (
        <div className="space-y-4">
          {SLOTS.map((slot) => {
            const items = diary.data!.entries.filter((e) => e.slot === slot);
            if (!items.length) return null;
            const kcal = items.reduce((s, e) => s + e.totals.kcal, 0);
            return (
              <Card key={slot} className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-4 py-3">
                  <h2 className="text-sm font-bold text-slate-900">{t(`slot.${slot}` as DictKey)}</h2>
                  <span className="text-xs font-semibold text-slate-600">{fmt(kcal)} kcal</span>
                </div>
                <ul className="divide-y divide-slate-100">
                  {items.map((e) => (
                    <li key={e.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900">
                        {e.name} {e.planItemId && <span className="ml-1 text-[10px] font-bold text-brand-600">PLAN</span>}
                      </span>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <QtyStepper value={e.qty} step={e.basis === "piece" ? 1 : 10} unit={unitShort(e.basis, e.pieceName)} label={e.name} onCommit={(qty) => (qty > 0 ? patch.mutate({ id: e.id, qty }) : del.mutate(e.id))} />
                        <div className="w-20 text-right text-xs">
                          <p className="font-extrabold">{fmt(e.totals.kcal)} kcal</p>
                          <p className="font-semibold text-sky-700">{fmt(e.totals.protein, 1)} g P</p>
                        </div>
                        <button onClick={() => del.mutate(e.id)} aria-label={`${t("common.delete")} ${e.name}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                          ✕
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <FoodSearchModal
        open={adding}
        onClose={() => setAdding(false)}
        title={t("diary.logFood")}
        dietType={prefs?.dietType}
        allergies={prefs?.allergies}
        defaultSlot={new Date().getHours() < 11 ? "breakfast" : new Date().getHours() < 16 ? "lunch" : new Date().getHours() < 19 ? "snack" : "dinner"}
        onPick={async (food, qty, slot) => sync(await api<DiaryResp>("/v1/diary", { method: "POST", body: { date, slot, foodId: food.id, qty } }))}
      />
    </div>
  );
}
