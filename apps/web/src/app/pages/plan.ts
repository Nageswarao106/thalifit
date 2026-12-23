import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from "@angular/core";
import type { Slot } from "@thalifit/core";
import { api, download, errorMessage } from "../core/api";
import { Data, qk } from "../core/data";
import { addDays, dayIndexOf, fmt, mondayOf, prettyDate, todayLocal, unitShort } from "../core/format";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import type { MealPlan, PlanItem } from "../core/types";
import { EmptyState, Modal, QtyStepper, Spinner } from "../ui/basics";
import { FoodSearch, MacroSummary, type FoodPick } from "../ui/food";
import { SLOT_TIME, macroSplit } from "../core/helpers";

@Component({
  selector: "tf-plan",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EmptyState, Modal, QtyStepper, Spinner, FoodSearch, MacroSummary],
  template: `
    <div class="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-white">{{ i18n.t("plan.title") }}</h1>
        <p class="mt-1 text-sm text-slate-400">{{ i18n.t("plan.weekOf") }} {{ prettyDate(week(), i18n.locale(), { day: "numeric", month: "long", year: "numeric" }) }}</p>
      </div>
      @if (plan.data()) {
        <div class="no-print flex flex-wrap gap-2">
          <button type="button" class="btn btn-dark btn-sm" (click)="excel()">⬇ {{ i18n.t("plan.excel") }}</button>
          <button type="button" class="btn btn-dark btn-sm" (click)="print()">🖨 {{ i18n.t("plan.print") }}</button>
          <button type="button" class="btn btn-gold btn-sm" (click)="confirmRegen.set(true)">↻ {{ i18n.t("plan.regenerate") }}</button>
        </div>
      }
    </div>

    <div class="no-print mb-5 flex items-center gap-2">
      <button type="button" class="btn btn-dark btn-sm" (click)="week.set(addDays(week(), -7))" [attr.aria-label]="i18n.t('plan.prevWeek')">←</button>
      <nav class="flex flex-1 gap-2 overflow-x-auto pb-1" aria-label="Days">
        @for (name of i18n.days(); track $index) {
          @let dd = plan.data()?.days?.[$index];
          <button type="button" class="day min-w-[84px] items-start text-left" (click)="day.set($index)" [attr.aria-current]="$index === day() ? 'date' : null">
            <span class="flex w-full items-center gap-1 text-sm font-extrabold text-white">
              {{ name }}
              @if (dd?.isFasting) {
                <span title="vrat">🪔</span>
              }
              @if (isThisWeek() && $index === todayIdx()) {
                <span class="ml-auto h-1.5 w-1.5 rounded-full bg-gold-300"></span>
              }
            </span>
            <span class="text-[11px] font-semibold text-slate-400">{{ dd ? fmt(dd.totals.kcal) + " kcal" : prettyDate(addDays(week(), $index), i18n.locale(), { day: "numeric", month: "short" }) }}</span>
          </button>
        }
      </nav>
      <button type="button" class="btn btn-dark btn-sm" (click)="week.set(addDays(week(), 7))" [attr.aria-label]="i18n.t('plan.nextWeek')">→</button>
    </div>

    @if (plan.isLoading()) {
      <div class="space-y-4"><div class="skeleton h-24"></div><div class="skeleton h-56"></div></div>
    } @else if (!plan.data()) {
      <div class="card">
        <tf-empty [text]="i18n.t('dash.noPlan')">
          <button type="button" class="btn btn-gold" [disabled]="busy()" (click)="generate()">
            @if (busy()) {
              <tf-spinner size="h-4 w-4" />
            }
            {{ i18n.t("dash.generate") }}
          </button>
        </tf-empty>
      </div>
    } @else if (current(); as d) {
      <div class="space-y-4">
        <tf-macros [totals]="d.totals" [targets]="plan.data()!.targets" />
        @for (meal of d.meals; track meal.slot) {
          <article class="card overflow-hidden">
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-4 py-3.5 sm:px-5">
              <div>
                <div class="flex items-center gap-2">
                  <span class="badge badge-slate">🕗 {{ slotTime[meal.slot] }}</span>
                  <span class="eyebrow">{{ i18n.t("slot." + meal.slot) }}</span>
                </div>
                @if (meal.templateName) {
                  <h2 class="mt-1 font-extrabold text-white">{{ i18n.pick(meal.templateName, meal.templateNameHi) }}</h2>
                }
              </div>
              <div class="flex flex-wrap items-center gap-3">
                <span class="macro-chip text-gold-300">🔥 {{ fmt(meal.totals.kcal) }} kcal</span>
                <span class="macro-chip text-sky-300">◎ {{ fmt(meal.totals.protein) }}g P</span>
                <span class="macro-chip text-lime-300">{{ fmt(meal.totals.fiber) }}g fib</span>
                <span class="no-print flex gap-1.5">
                  <button type="button" class="btn btn-dark btn-sm" [disabled]="swapping() === meal.slot" (click)="swap(meal.slot)">
                    @if (swapping() === meal.slot) {
                      <tf-spinner size="h-3.5 w-3.5" />
                    } @else {
                      ⇄
                    }
                    {{ i18n.t("plan.swap") }}
                  </button>
                  <button type="button" class="btn btn-sky btn-sm" (click)="adding.set(meal.slot)">+ {{ i18n.t("common.add") }}</button>
                </span>
              </div>
            </div>
            @let sp = split(meal.totals);
            <div class="flex h-1 overflow-hidden bg-white/[0.04]" aria-hidden="true">
              <span class="bg-sky-400" [style.width.%]="sp.p"></span><span class="bg-gold-300" [style.width.%]="sp.c"></span><span class="bg-emerald-400" [style.width.%]="sp.f"></span>
            </div>
            <ul class="divide-y divide-white/[0.06]">
              @for (i of meal.items; track i.id) {
                <li class="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
                  <div class="min-w-0 flex-1">
                    <span class="block truncate text-sm font-bold text-white">{{ i18n.pick(i.name, i.nameHi) }}</span>
                    <span class="text-[11px] text-slate-400">
                      {{ fmt(i.per.kcal) }} kcal · {{ fmt(i.per.protein, 1) }} g P {{ i18n.t("food.per") }} {{ perLabel(i) }}
                      @if (i.booster) {
                        <span class="badge badge-sky ml-1">{{ i18n.t("plan.booster") }}</span>
                      }
                    </span>
                  </div>
                  <div class="flex items-center justify-between gap-3 sm:justify-end">
                    <tf-qty [value]="i.qty" [step]="i.step" [unit]="unit(i)" [label]="i.name" (committed)="patch(i.id, $event)" />
                    <div class="w-20 text-right text-xs">
                      <p class="font-extrabold text-gold-300">{{ fmt(i.totals.kcal) }} kcal</p>
                      <p class="font-bold text-sky-300">{{ fmt(i.totals.protein, 1) }} g P</p>
                    </div>
                    <button type="button" (click)="remove(i.id)" [attr.aria-label]="i18n.t('common.delete') + ' ' + i.name" class="no-print rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300">
                      <svg class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" d="M6 18 18 6M6 6l12 12" /></svg>
                    </button>
                  </div>
                </li>
              }
            </ul>
          </article>
        }
        <p class="text-xs text-slate-500">{{ i18n.t("common.disclaimer") }}</p>
      </div>
    }

    <tf-food-search
      [open]="adding() !== null"
      [defaultSlot]="adding() ?? 'breakfast'"
      [showSlot]="false"
      [dietType]="prefs()?.dietType"
      [allergies]="prefs()?.allergies ?? []"
      [onPick]="addItem"
      (closed)="adding.set(null)"
    />

    <tf-modal [open]="confirmRegen()" [title]="i18n.t('plan.regenerate')" (closed)="confirmRegen.set(false)">
      <p class="text-sm text-slate-300">{{ i18n.t("plan.regenerateConfirm") }}</p>
      <div class="mt-6 flex justify-end gap-2">
        <button type="button" class="btn btn-ghost" (click)="confirmRegen.set(false)">{{ i18n.t("common.cancel") }}</button>
        <button type="button" class="btn btn-danger" [disabled]="busy()" (click)="generate()">
          @if (busy()) {
            <tf-spinner size="h-4 w-4" />
          }
          {{ i18n.t("plan.regenerate") }}
        </button>
      </div>
    </tf-modal>
  `,
})
export class PlanPage {
  /** Optional ?day=0..6 from the dashboard week strip. */
  readonly dayParam = input<string | undefined>(undefined, { alias: "day" });
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly fmt = fmt;
  protected readonly prettyDate = prettyDate;
  protected readonly addDays = addDays;
  protected readonly slotTime = SLOT_TIME;
  protected readonly split = macroSplit;

  private readonly profile = this.data.profile();
  private readonly tz = computed(() => this.profile.data()?.profile?.timezone);
  protected readonly todayIdx = computed(() => dayIndexOf(todayLocal(this.tz())));
  protected readonly week = linkedSignal(() => mondayOf(todayLocal(this.tz())));
  protected readonly day = linkedSignal(() => {
    const p = Number(this.dayParam());
    return Number.isInteger(p) && p >= 0 && p <= 6 ? p : this.todayIdx();
  });
  protected readonly plan = this.data.plan(this.week);
  protected readonly prefs = computed(() => this.profile.data()?.profile?.preferences);
  protected readonly current = computed(() => this.plan.data()?.days[this.day()] ?? null);
  protected readonly isThisWeek = computed(() => this.week() === mondayOf(todayLocal(this.tz())));
  protected readonly adding = signal<Slot | null>(null);
  protected readonly confirmRegen = signal(false);
  protected readonly busy = signal(false);
  protected readonly swapping = signal<Slot | null>(null);

  protected unit = (i: PlanItem) => unitShort(i.basis, i.pieceName);
  protected perLabel = (i: PlanItem) => (i.basis === "piece" ? `1 ${i.pieceName ?? "pc"}` : i.basis.replace("100", "100 "));

  private setPlan(p: MealPlan) {
    this.data.qc.setData(qk.plan(this.week()), p);
    void this.data.qc.invalidate(["today"]);
  }

  private async mutate(fn: () => Promise<{ plan: MealPlan }>) {
    try {
      this.setPlan((await fn()).plan);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    }
  }

  protected async generate() {
    this.busy.set(true);
    await this.mutate(() => api("/v1/plans/generate", { method: "POST", body: { weekStart: this.week() } }));
    this.busy.set(false);
    this.confirmRegen.set(false);
  }

  protected patch(id: string, qty: number) {
    void this.mutate(() => api(`/v1/plans/items/${id}`, { method: "PATCH", body: { qty } }));
  }

  protected remove(id: string) {
    void this.mutate(() => api(`/v1/plans/items/${id}`, { method: "DELETE" }));
  }

  protected async swap(slot: Slot) {
    this.swapping.set(slot);
    await this.mutate(() => api(`/v1/plans/${this.plan.data()!.id}/swap`, { method: "POST", body: { dayIndex: this.day(), slot } }));
    this.swapping.set(null);
  }

  protected excel() {
    download(`/v1/exports/plan.xlsx?weekStart=${this.week()}`, `ThaliFit-${this.week()}.xlsx`).catch((e) => this.toasts.error(errorMessage(e)));
  }

  protected print() {
    window.print();
  }

  protected readonly addItem = async ({ food, qty }: FoodPick) => {
    try {
      const r = await api<{ plan: MealPlan; warning: string | null }>(`/v1/plans/${this.plan.data()!.id}/items`, {
        method: "POST",
        body: { dayIndex: this.day(), slot: this.adding(), foodId: food.id, qty },
      });
      this.setPlan(r.plan);
      if (r.warning) this.toasts.error("⚠️ This food doesn't match your diet settings.");
    } catch (e) {
      this.toasts.error(errorMessage(e));
      throw e;
    }
  };
}
