import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from "@angular/core";
import { SLOTS } from "@thalifit/core";
import { api, errorMessage } from "../core/api";
import { Data, qk, type DiaryResp } from "../core/data";
import { addDays, fmt, prettyDate, todayLocal, unitShort } from "../core/format";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import type { DiaryEntry } from "../core/types";
import { EmptyState, QtyStepper } from "../ui/basics";
import { FoodSearch, MacroSummary, type FoodPick } from "../ui/food";
import { slotForHour } from "../core/helpers";

@Component({
  selector: "tf-diary",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyState, QtyStepper, FoodSearch, MacroSummary],
  template: `
    <div class="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-white">{{ i18n.t("diary.title") }}</h1>
        <p class="mt-1 text-sm text-slate-400">{{ prettyDate(date(), i18n.locale(), { weekday: "long", day: "numeric", month: "long" }) }}</p>
      </div>
      <button type="button" class="btn btn-gold" (click)="adding.set(true)">＋ {{ i18n.t("diary.logFood") }}</button>
    </div>

    <div class="mb-5 flex flex-wrap items-center gap-2">
      <button type="button" class="btn btn-dark btn-sm" (click)="date.set(addDays(date(), -1))" aria-label="Previous day">←</button>
      <input type="date" class="input w-auto" [max]="today()" [value]="date()" (change)="pickDate($any($event.target).value)" />
      <button type="button" class="btn btn-dark btn-sm" [disabled]="date() >= today()" (click)="date.set(addDays(date(), 1))" aria-label="Next day">→</button>
      @if (date() !== today()) {
        <button type="button" class="btn btn-ghost btn-sm" (click)="date.set(today())">{{ i18n.t("common.today") }}</button>
      }
    </div>

    @if (targets() && diary.data()) {
      <div class="mb-5"><tf-macros [totals]="diary.data()!.totals" [targets]="targets()!" /></div>
    }

    @if (diary.isLoading()) {
      <div class="skeleton h-48"></div>
    } @else if (!diary.data()?.entries?.length) {
      <div class="card">
        <tf-empty [text]="i18n.t('diary.empty')">
          <button type="button" class="btn btn-gold" (click)="adding.set(true)">＋ {{ i18n.t("diary.logFood") }}</button>
        </tf-empty>
      </div>
    } @else {
      <div class="space-y-4">
        @for (g of groups(); track g.slot) {
          <section class="card overflow-hidden">
            <div class="flex items-center justify-between border-b border-white/[0.06] px-4 py-3 sm:px-5">
              <h2 class="eyebrow">{{ i18n.t("slot." + g.slot) }}</h2>
              <span class="macro-chip text-gold-300">🔥 {{ fmt(g.kcal) }} kcal</span>
            </div>
            <ul class="divide-y divide-white/[0.06]">
              @for (e of g.items; track e.id) {
                <li class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                  <span class="min-w-0 flex-1 truncate text-sm font-bold text-white">
                    {{ e.name }}
                    @if (e.planItemId) {
                      <span class="badge badge-gold ml-1">PLAN</span>
                    }
                  </span>
                  <div class="flex items-center justify-between gap-3 sm:justify-end">
                    <tf-qty [value]="e.qty" [step]="e.basis === 'piece' ? 1 : 10" [unit]="unit(e)" [label]="e.name" (committed)="$event > 0 ? patch(e.id, $event) : remove(e.id)" />
                    <div class="w-20 text-right text-xs">
                      <p class="font-extrabold text-gold-300">{{ fmt(e.totals.kcal) }} kcal</p>
                      <p class="font-bold text-sky-300">{{ fmt(e.totals.protein, 1) }} g P</p>
                    </div>
                    <button type="button" (click)="remove(e.id)" [attr.aria-label]="i18n.t('common.delete') + ' ' + e.name" class="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300">✕</button>
                  </div>
                </li>
              }
            </ul>
          </section>
        }
      </div>
    }

    <tf-food-search
      [open]="adding()"
      [title]="i18n.t('diary.logFood')"
      [defaultSlot]="defaultSlot"
      [dietType]="prefs()?.dietType"
      [allergies]="prefs()?.allergies ?? []"
      [onPick]="log"
      (closed)="adding.set(false)"
    />
  `,
})
export class DiaryPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly fmt = fmt;
  protected readonly prettyDate = prettyDate;
  protected readonly addDays = addDays;
  private readonly profile = this.data.profile();
  protected readonly today = computed(() => todayLocal(this.profile.data()?.profile?.timezone));
  protected readonly date = linkedSignal(() => this.today());
  protected readonly diary = this.data.diary(this.date);
  protected readonly prefs = computed(() => this.profile.data()?.profile?.preferences);
  protected readonly targets = computed(() => this.profile.data()?.targets ?? null);
  protected readonly adding = signal(false);
  protected readonly defaultSlot = slotForHour(new Date().getHours());
  protected readonly groups = computed(() =>
    SLOTS.map((slot) => {
      const items = (this.diary.data()?.entries ?? []).filter((e) => e.slot === slot);
      return { slot, items, kcal: items.reduce((s, e) => s + e.totals.kcal, 0) };
    }).filter((g) => g.items.length),
  );

  protected unit = (e: DiaryEntry) => unitShort(e.basis, e.pieceName);

  protected pickDate(v: string) {
    if (v) this.date.set(v > this.today() ? this.today() : v);
  }

  private sync(r: DiaryResp) {
    this.data.qc.setData(qk.diary(this.date()), r);
    void this.data.qc.invalidate(["today"]);
    void this.data.qc.invalidate(["plan"]);
  }

  private async mutate(fn: () => Promise<DiaryResp>) {
    try {
      this.sync(await fn());
    } catch (e) {
      this.toasts.error(errorMessage(e));
    }
  }

  protected patch(id: string, qty: number) {
    void this.mutate(() => api(`/v1/diary/${id}`, { method: "PATCH", body: { qty } }));
  }

  protected remove(id: string) {
    void this.mutate(() => api(`/v1/diary/${id}`, { method: "DELETE" }));
  }

  protected readonly log = async ({ food, qty, slot }: FoodPick) => {
    try {
      this.sync(await api<DiaryResp>("/v1/diary", { method: "POST", body: { date: this.date(), slot, foodId: food.id, qty } }));
    } catch (e) {
      this.toasts.error(errorMessage(e));
      throw e;
    }
  };
}
