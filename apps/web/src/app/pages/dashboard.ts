import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, output, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import type { Slot } from "@thalifit/core";
import { api, errorMessage } from "../core/api";
import { Data, qk } from "../core/data";
import { fmt, pct, portionLabel, prettyDate, todayLocal } from "../core/format";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import type { MealPlan, PlanMeal, Today } from "../core/types";
import { SLOT_TIME, macroSplit, slotForHour } from "../core/helpers";
import { EmptyState, Spinner } from "../ui/basics";
import { FoodSearch, type FoodPick } from "../ui/food";

const GLASS_ML = 250;

@Component({
  selector: "tf-meal-card",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Spinner],
  template: `@let m = meal();
    <article class="card p-4 sm:p-5" [class.shadow-glow]="allEaten()">
      <div class="flex flex-wrap items-center gap-2">
        <span class="badge badge-slate">🕗 {{ time() }}</span>
        <span class="eyebrow">{{ i18n.t("slot." + m.slot) }}</span>
        @if (fasting()) {
          <span class="badge badge-gold">🪔 Vrat</span>
        }
        @if (hasBooster()) {
          <span class="badge badge-sky">{{ i18n.t("plan.booster") }}</span>
        }
      </div>
      <h3 class="mt-2 text-lg font-extrabold text-white">{{ title() }}</h3>

      <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1.6fr_1fr_1fr]">
        <button type="button" class="btn" [class]="allEaten() ? 'btn-done' : 'btn-gold'" [disabled]="busy() !== null" (click)="toggleEaten()">
          @if (busy() === "eat") {
            <tf-spinner size="h-4 w-4" />
          }
          {{ allEaten() ? i18n.t("ui.completed") + " · " + i18n.t("dash.undo") : i18n.t("ui.notCompleted") }}
        </button>
        <button type="button" class="btn btn-dark" [disabled]="busy() !== null || !planId()" (click)="swap()">
          @if (busy() === "swap") {
            <tf-spinner size="h-4 w-4" />
          } @else {
            ⇄
          }
          {{ i18n.t("plan.swap") }}
        </button>
        <button type="button" class="btn btn-sky" [disabled]="!planId()" (click)="addFood.emit(m.slot)">+ {{ i18n.t("ui.addFood") }}</button>
      </div>

      <div class="mt-3 flex h-1.5 overflow-hidden rounded-full bg-white/[0.06]" role="img" [attr.aria-label]="'Protein ' + split().p.toFixed(0) + '%, carbs ' + split().c.toFixed(0) + '%, fat ' + split().f.toFixed(0) + '%'">
        <span class="bg-sky-400" [style.width.%]="split().p"></span>
        <span class="bg-gold-300" [style.width.%]="split().c"></span>
        <span class="bg-emerald-400" [style.width.%]="split().f"></span>
      </div>

      <div class="panel mt-3 flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
        <div class="flex flex-wrap gap-x-4 gap-y-1">
          <span class="macro-chip text-gold-300">🔥 {{ fmt(m.totals.kcal) }} kcal</span>
          <span class="macro-chip text-sky-300">◎ {{ fmt(m.totals.protein) }}g P</span>
          <span class="macro-chip text-gold-200">{{ fmt(m.totals.carbs) }}g C</span>
          <span class="macro-chip text-emerald-300">{{ fmt(m.totals.fat) }}g F</span>
          <span class="macro-chip text-lime-300">{{ fmt(m.totals.fiber, 1) }}g {{ i18n.t("common.fiber") }}</span>
        </div>
        <button type="button" class="btn btn-sky btn-sm" [attr.aria-expanded]="open()" (click)="open.set(!open())">
          {{ open() ? "▴" : "▾" }} {{ i18n.t("ui.ingredients") }} ({{ m.items.length }} {{ i18n.t("ui.items") }})
        </button>
      </div>

      @if (open()) {
        <ul class="mt-3 divide-y divide-white/[0.06] text-sm">
          @for (i of m.items; track i.id) {
            <li class="flex items-center justify-between gap-3 py-2">
              <span class="truncate" [class]="i.eatenEntryId ? 'text-slate-500 line-through' : 'text-slate-200'">{{ i18n.pick(i.name, i.nameHi) }}</span>
              <span class="shrink-0 text-xs font-bold text-slate-300">{{ portion(i) }} · <span class="text-gold-300">{{ fmt(i.totals.kcal) }} kcal</span></span>
            </li>
          }
        </ul>
      }
    </article>`,
})
export class MealCard {
  readonly meal = input.required<PlanMeal>();
  readonly date = input.required<string>();
  readonly dayIndex = input.required<number>();
  readonly planId = input<string | null>(null);
  readonly fasting = input(false);
  readonly addFood = output<Slot>();
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly fmt = fmt;
  protected readonly open = signal(false);
  protected readonly busy = signal<"eat" | "swap" | null>(null);
  protected readonly time = computed(() => SLOT_TIME[this.meal().slot]);
  protected readonly split = computed(() => macroSplit(this.meal().totals));
  protected readonly hasBooster = computed(() => this.meal().items.some((i) => i.booster));
  protected readonly allEaten = computed(() => this.meal().items.length > 0 && this.meal().items.every((i) => !!i.eatenEntryId));
  protected readonly title = computed(() => {
    const m = this.meal();
    return this.i18n.pick(m.templateName, m.templateNameHi) || m.items.map((i) => this.i18n.pick(i.name, i.nameHi)).join(", ");
  });
  protected portion = (i: PlanMeal["items"][number]) => portionLabel(i.qty, i.basis, i.pieceName, i.gramsPerPiece);

  protected async toggleEaten() {
    const m = this.meal();
    this.busy.set("eat");
    try {
      if (this.allEaten()) {
        for (const i of m.items) if (i.eatenEntryId) await api(`/v1/diary/${i.eatenEntryId}`, { method: "DELETE" });
      } else {
        const ids = m.items.filter((i) => !i.eatenEntryId && i.qty > 0).map((i) => i.id);
        await api("/v1/diary/from-plan", { method: "POST", body: { date: this.date(), planItemIds: ids } });
      }
      this.data.invalidateDay();
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }

  protected async swap() {
    this.busy.set("swap");
    try {
      await api<{ plan: MealPlan }>(`/v1/plans/${this.planId()}/swap`, { method: "POST", body: { dayIndex: this.dayIndex(), slot: this.meal().slot } });
      this.data.invalidateDay();
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.busy.set(null);
    }
  }
}

@Component({
  selector: "tf-dashboard",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, MealCard, FoodSearch, EmptyState, Spinner],
  template: `
    <div class="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-sm font-semibold text-slate-400">{{ greeting() }}{{ firstName() ? ", " + firstName() : "" }} 🙏</p>
        <h1 class="text-3xl font-black tracking-tight text-white">{{ i18n.t("ui.todaysDiet") }}</h1>
        <p class="mt-0.5 text-xs font-semibold text-slate-400">
          {{ prettyDate(date(), i18n.locale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" }) }} ·
          <span [class]="isTrainingDay() ? 'text-sky-300' : 'text-slate-400'">{{ isTrainingDay() ? i18n.t("ui.trainingDay") : i18n.t("ui.restDayShort") }}</span>
        </p>
      </div>
      @if (summary.data()?.streakDays) {
        <span class="badge badge-gold px-3 py-1 text-xs">🔥 {{ summary.data()!.streakDays }} {{ i18n.t("dash.streak") }}</span>
      }
    </div>

    <div class="space-y-3">
      @if (me.data()?.email && !me.data()?.emailVerified) {
        <div class="alert alert-warn">{{ i18n.t("dash.verifyEmail") }}</div>
      }
      @if (today.data()?.isFasting) {
        <div class="alert alert-info">🪔 {{ i18n.t("dash.fasting") }}</div>
      }
    </div>

    <!-- Calories remaining hero -->
    @if (targets() && today.data()) {
      @let tg = targets()!;
      @let eaten = today.data()!.diary.totals;
      <section class="card mt-4 p-5 sm:p-6" aria-labelledby="cal-h">
        <div class="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p id="cal-h" class="eyebrow">{{ remaining() >= 0 ? i18n.t("ui.caloriesLeft") : i18n.t("ui.over") }}</p>
            <p class="mt-1 text-5xl font-black tracking-tight" [class]="remaining() >= 0 ? 'text-white' : 'text-rose-300'">
              {{ fmt(abs(remaining())) }} <span class="text-base font-bold text-gold-300">kcal</span>
            </p>
          </div>
          <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:flex-col sm:items-end">
            <span class="badge badge-gold">{{ calPct() >= 100 ? "✓" : "●" }} {{ calPct() }}%</span>
            <p class="text-sm font-bold text-slate-300">{{ fmt(eaten.kcal) }} <span class="text-slate-500">/ {{ fmt(tg.calories) }} kcal</span></p>
            <a routerLink="/settings" class="btn btn-dark btn-sm ml-auto sm:ml-0">⚙ {{ i18n.t("set.targets") }}</a>
          </div>
        </div>
        <div class="track mt-5 h-2.5"><span class="bg-gradient-to-r from-gold-300 to-gold-600" [style.width.%]="min(100, calPct())"></span></div>

        <div class="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
          @for (x of macroTiles(); track x.key) {
            <div class="panel p-3.5">
              <div class="flex justify-between text-xs font-extrabold"><span [class]="x.text">{{ x.label }}</span><span class="text-slate-400">{{ x.pct }}%</span></div>
              <p class="mt-1 text-sm font-extrabold text-white">{{ fmt(x.v) }}g <span class="font-semibold text-slate-500">/ {{ fmt(x.max) }}g</span></p>
              <div class="track mt-2 h-1.5"><span [class]="x.bar" [style.width.%]="min(100, x.pct)"></span></div>
            </div>
          }
        </div>

        <button type="button" class="btn btn-gold btn-lg mt-5 w-full" (click)="logging.set(true)">＋ {{ i18n.t("ui.searchAdd") }}</button>

        <div class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4">
          <div class="flex items-center gap-2 text-sm text-slate-300">
            💧 {{ i18n.t("common.water") }}: <strong class="text-white">{{ glasses() }}/{{ glassTarget() }}</strong> <span class="text-xs text-slate-500">{{ i18n.t("ui.glasses") }}</span>
            <button type="button" class="btn btn-dark btn-sm" aria-label="-1 glass" [disabled]="water() <= 0 || savingCheckin()" (click)="saveCheckin({ waterMl: max(0, water() - glass) })">−</button>
            <button type="button" class="btn btn-sky btn-sm" [disabled]="savingCheckin()" (click)="saveCheckin({ waterMl: water() + glass })">{{ i18n.t("dash.addGlass") }}</button>
          </div>
          <a routerLink="/diary" class="btn btn-dark btn-sm">📋 {{ i18n.t("dash.eaten") }} ({{ today.data()!.diary.entries.length }})</a>
        </div>
      </section>
    } @else {
      <div class="skeleton mt-4 h-72"></div>
    }

    <!-- Week strip -->
    <nav class="mt-6 flex gap-2 overflow-x-auto pb-1" aria-label="Week">
      @for (d of i18n.days(); track $index) {
        <a class="day" [routerLink]="['/plan']" [queryParams]="{ day: $index }" [attr.aria-current]="$index === dayIndex() ? 'date' : null">
          <span class="text-sm font-extrabold text-white">{{ d }}</span>
          <span class="text-[10px] font-semibold" [class]="kindOf($index) === 'rest' ? 'text-slate-500' : 'text-sky-300'">{{ kindOf($index) === "rest" ? i18n.t("ui.rest") : i18n.t("ui.train") }}</span>
        </a>
      }
    </nav>

    <div class="mt-5 grid gap-6 lg:grid-cols-12">
      <section class="space-y-4 lg:col-span-8" aria-labelledby="meals-h">
        <div class="flex items-center justify-between">
          <h2 id="meals-h" class="text-lg font-black text-white">{{ i18n.t("dash.todayMeals") }} ({{ eatenMeals() }}/{{ today.data()?.meals?.length ?? 0 }})</h2>
          <a routerLink="/plan" class="text-sm font-bold text-gold-300 hover:underline">{{ i18n.t("nav.plan") }} →</a>
        </div>
        @if (today.isLoading()) {
          <div class="skeleton h-48"></div>
          <div class="skeleton h-48"></div>
        } @else if (today.data()?.meals?.length) {
          @for (m of today.data()!.meals; track m.slot) {
            <tf-meal-card [meal]="m" [date]="date()" [dayIndex]="today.data()!.dayIndex" [planId]="today.data()!.planId" [fasting]="today.data()!.isFasting" (addFood)="addingTo.set($event)" />
          }
        } @else {
          <div class="card">
            <tf-empty [text]="i18n.t('dash.noPlan')">
              <button type="button" class="btn btn-gold" [disabled]="generating()" (click)="generate()">
                @if (generating()) {
                  <tf-spinner size="h-4 w-4" />
                }
                {{ i18n.t("dash.generate") }}
              </button>
            </tf-empty>
          </div>
        }
      </section>

      <aside class="space-y-4 lg:col-span-4">
        <section class="card-blue p-4">
          <div class="mb-3 flex items-center justify-between">
            <h2 class="font-extrabold text-white">🏋️ {{ i18n.t("dash.todayWorkout") }}</h2>
            @if (workout()?.exercises?.length) {
              <span class="badge badge-sky">{{ doneCount() }}/{{ workout()!.exercises.length }}</span>
            }
          </div>
          @if (today.isLoading()) {
            <div class="space-y-2"><div class="skeleton h-5 w-32"></div><div class="skeleton h-12"></div><div class="skeleton h-12"></div></div>
          } @else if (!workout() || workout()!.kind === "rest") {
            <p class="text-sm text-slate-300">{{ i18n.t("dash.restDay") }}</p>
          } @else {
            <span class="badge badge-violet">{{ i18n.t("focus." + workout()!.focus) }}</span>
            <ul class="mt-3 space-y-1.5">
              @for (e of workout()!.exercises; track e.id) {
                <li>
                  <label class="flex cursor-pointer items-start gap-3 rounded-xl p-2 hover:bg-white/[0.04]">
                    <input type="checkbox" class="check mt-1" [checked]="isDone(e)" (change)="toggleExercise(e.id, $any($event.target).checked)" />
                    <span class="min-w-0">
                      <span class="block text-sm font-bold" [class]="isDone(e) ? 'text-slate-500 line-through' : 'text-white'">{{ i18n.pick(e.name, e.nameHi) }}</span>
                      <span class="block text-xs text-slate-400">{{ e.sets }} × {{ e.reps }} · {{ e.load }}</span>
                    </span>
                  </label>
                </li>
              }
            </ul>
          }
          <a routerLink="/workouts" class="mt-3 inline-block text-xs font-bold text-sky-300 hover:underline">{{ i18n.t("nav.workouts") }} →</a>
        </section>

        <section class="card p-4">
          <h2 class="mb-3 font-extrabold text-white">{{ i18n.t("dash.checkin") }}</h2>
          <form class="flex items-end gap-2" (submit)="$event.preventDefault(); steps() && saveCheckin({ steps: +steps() })">
            <label class="flex-1 text-sm font-semibold text-slate-300">
              👣 {{ i18n.t("common.steps") }} <span class="text-xs font-normal text-slate-500">/ {{ stepGoal().toLocaleString("en-IN") }}</span>
              <input class="input mt-1" inputmode="numeric" [value]="steps()" (input)="steps.set(digits($any($event.target).value))" />
            </label>
            <button type="submit" class="btn btn-dark" [disabled]="!steps() || savingCheckin()">{{ i18n.t("common.save") }}</button>
          </form>
          <form class="mt-4 flex items-end gap-2" (submit)="$event.preventDefault(); saveWeight()">
            <label class="flex-1 text-sm font-semibold text-slate-300">
              ⚖️ {{ i18n.t("dash.weighIn") }} (kg)
              <input class="input mt-1" inputmode="decimal" placeholder="72.4" [value]="weight()" (input)="weight.set(decimal($any($event.target).value))" />
            </label>
            <button type="submit" class="btn btn-gold" [disabled]="!(+weight() >= 25) || savingWeight()">
              @if (savingWeight()) {
                <tf-spinner size="h-4 w-4" />
              }
              {{ i18n.t("common.save") }}
            </button>
          </form>
        </section>

        @if (targets()?.warnings?.includes("MEDICAL_SUPERVISION")) {
          <div class="alert alert-warn">{{ i18n.t("warn.MEDICAL_SUPERVISION") }}</div>
        }
      </aside>
    </div>

    <tf-food-search
      [open]="logging()"
      [title]="i18n.t('diary.logFood')"
      [defaultSlot]="defaultSlot"
      [dietType]="prefs()?.dietType"
      [allergies]="prefs()?.allergies ?? []"
      [onPick]="logFood"
      (closed)="logging.set(false)"
    />
    <tf-food-search
      [open]="addingTo() !== null"
      [defaultSlot]="addingTo() ?? 'breakfast'"
      [showSlot]="false"
      [dietType]="prefs()?.dietType"
      [allergies]="prefs()?.allergies ?? []"
      [onPick]="addToPlan"
      (closed)="addingTo.set(null)"
    />
  `,
})
export class DashboardPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly fmt = fmt;
  protected readonly prettyDate = prettyDate;
  protected readonly min = Math.min;
  protected readonly max = Math.max;
  protected readonly abs = Math.abs;
  protected readonly glass = GLASS_ML;
  protected readonly digits = (s: string) => s.replace(/\D/g, "");
  protected readonly decimal = (s: string) => s.replace(/[^\d.]/g, "");

  protected readonly me = this.data.me();
  private readonly profile = this.data.profile();
  protected readonly date = computed(() => todayLocal(this.profile.data()?.profile?.timezone));
  protected readonly today = this.data.today(this.date);
  protected readonly summary = this.data.summary(this.date);
  private readonly workouts = this.data.workouts();
  private readonly checkins = this.data.checkins(() => [this.date(), this.date()]);

  protected readonly targets = computed(() => this.profile.data()?.targets ?? null);
  protected readonly prefs = computed(() => this.profile.data()?.profile?.preferences);
  protected readonly stepGoal = computed(() => this.prefs()?.stepGoal ?? 8000);
  protected readonly firstName = computed(() => this.me.data()?.name?.split(" ")[0] ?? "");
  protected readonly dayIndex = computed(() => this.today.data()?.dayIndex ?? (new Date().getDay() + 6) % 7);
  protected readonly workout = computed(() => this.today.data()?.workout ?? null);
  protected readonly remaining = computed(() => (this.targets()?.calories ?? 0) - (this.today.data()?.diary.totals.kcal ?? 0));
  protected readonly calPct = computed(() => pct(this.today.data()?.diary.totals.kcal ?? 0, this.targets()?.calories ?? 0));
  protected readonly eatenMeals = computed(() => (this.today.data()?.meals ?? []).filter((m) => m.items.length && m.items.every((i) => i.eatenEntryId)).length);
  protected readonly isTrainingDay = computed(() => {
    const w = this.workout();
    return !!w && w.kind !== "rest";
  });
  protected readonly macroTiles = computed(() => {
    const t = this.today.data()?.diary.totals;
    const g = this.targets();
    if (!t || !g) return [];
    return [
      { key: "p", label: this.i18n.t("common.protein"), v: t.protein, max: g.protein, text: "text-sky-300", bar: "bg-sky-400" },
      { key: "c", label: this.i18n.t("common.carbs"), v: t.carbs, max: g.carbs, text: "text-gold-300", bar: "bg-gold-300" },
      { key: "f", label: this.i18n.t("common.fat"), v: t.fat, max: g.fat, text: "text-emerald-300", bar: "bg-emerald-400" },
    ].map((x) => ({ ...x, pct: pct(x.v, x.max) }));
  });

  protected readonly water = computed(() => this.checkins.data()?.[0]?.waterMl ?? 0);
  protected readonly glasses = computed(() => Math.round(this.water() / GLASS_ML));
  protected readonly glassTarget = computed(() => Math.round((this.targets()?.waterMl ?? 3000) / GLASS_ML));
  protected readonly steps = linkedSignal(() => {
    const s = this.checkins.data()?.[0]?.steps;
    return s ? String(s) : "";
  });
  protected readonly weight = signal("");
  protected readonly savingCheckin = signal(false);
  protected readonly savingWeight = signal(false);
  protected readonly generating = signal(false);
  protected readonly logging = signal(false);
  protected readonly addingTo = signal<Slot | null>(null);
  protected readonly defaultSlot = slotForHour(new Date().getHours());
  private readonly pendingDone = signal<Record<string, boolean>>({});
  protected readonly doneCount = computed(() => this.workout()?.exercises.filter((e) => this.isDone(e)).length ?? 0);

  protected greeting() {
    const h = new Date().getHours();
    return this.i18n.t(h < 12 ? "dash.greeting.morning" : h < 17 ? "dash.greeting.afternoon" : "dash.greeting.evening");
  }

  protected kindOf(i: number) {
    return this.workouts.data()?.days.find((d) => d.dayIndex === i)?.kind ?? "rest";
  }

  protected isDone(e: { id: string; done?: boolean }) {
    return this.pendingDone()[e.id] ?? !!e.done;
  }

  /** Optimistic: the tick shows immediately and rolls back if the server rejects it. */
  protected async toggleExercise(id: string, completed: boolean) {
    const date = this.date();
    const key = qk.today(date);
    this.pendingDone.update((p) => ({ ...p, [id]: completed }));
    const prev = this.data.qc.getData<Today>(key);
    if (prev?.workout) {
      this.data.qc.setData<Today>(key, { ...prev, workout: { ...prev.workout, exercises: prev.workout.exercises.map((e) => (e.id === id ? { ...e, done: completed } : e)) } });
    }
    try {
      await api("/v1/workouts/log", { method: "PUT", body: { date, exerciseId: id, completed } });
    } catch (e) {
      if (prev) this.data.qc.setData(key, prev);
      this.toasts.error(errorMessage(e));
    } finally {
      this.pendingDone.update(({ [id]: _drop, ...rest }) => rest);
      void this.data.qc.invalidate(["workout-log", date]);
    }
  }

  protected async saveCheckin(body: Record<string, unknown>) {
    this.savingCheckin.set(true);
    try {
      await api(`/v1/progress/checkins/${this.date()}`, { method: "PUT", body });
      await Promise.all([this.data.qc.invalidate(["checkins"]), this.data.qc.invalidate(["progress-summary"])]);
      if (body["steps"]) this.toasts.show(this.i18n.t("common.saved"));
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.savingCheckin.set(false);
    }
  }

  protected async saveWeight() {
    if (!(Number(this.weight()) >= 25)) return;
    this.savingWeight.set(true);
    try {
      await api(`/v1/progress/metrics/${this.date()}`, { method: "PUT", body: { weightKg: Number(this.weight()) } });
      this.weight.set("");
      this.toasts.show(this.i18n.t("common.saved"));
      void this.data.qc.invalidate(["progress-summary"]);
      void this.data.qc.invalidate(["metrics"]);
      void this.data.qc.invalidate(qk.profile);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.savingWeight.set(false);
    }
  }

  protected async generate() {
    this.generating.set(true);
    try {
      await Promise.all([api("/v1/plans/generate", { method: "POST", body: {} }), api("/v1/workouts/generate", { method: "POST" })]);
      this.data.invalidateDay();
      void this.data.qc.invalidate(qk.workouts);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.generating.set(false);
    }
  }

  protected readonly logFood = async ({ food, qty, slot }: FoodPick) => {
    try {
      await api("/v1/diary", { method: "POST", body: { date: this.date(), slot, foodId: food.id, qty } });
      this.data.invalidateDay();
      this.toasts.show(`✓ ${this.i18n.pick(food.name, food.nameHi)}`);
    } catch (e) {
      this.toasts.error(errorMessage(e));
      throw e;
    }
  };

  protected readonly addToPlan = async ({ food, qty }: FoodPick) => {
    const t = this.today.data();
    if (!t?.planId) return;
    try {
      const r = await api<{ plan: MealPlan; warning: string | null }>(`/v1/plans/${t.planId}/items`, { method: "POST", body: { dayIndex: t.dayIndex, slot: this.addingTo(), foodId: food.id, qty } });
      this.data.invalidateDay();
      if (r.warning) this.toasts.error("⚠️ This food doesn't match your diet settings.");
    } catch (e) {
      this.toasts.error(errorMessage(e));
      throw e;
    }
  };
}
