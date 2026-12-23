import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from "@angular/core";
import { SLOTS, macrosForQty, type Macros, type Slot } from "@thalifit/core";
import { Data } from "../core/data";
import { fmt, pct, unitShort } from "../core/format";
import { I18n } from "../core/i18n";
import type { Food, Targets } from "../core/types";
import { DietMark, Modal, Spinner, debounced } from "./basics";

@Component({
  selector: "tf-food-result",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DietMark],
  template: `<button type="button" (click)="picked.emit()" class="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-white/[0.04] focus:bg-white/[0.06] focus:outline-none">
    <tf-diet-mark [diet]="food().diet" />
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-semibold text-white">{{ i18n.pick(food().name, food().nameHi) }}</p>
      <p class="truncate text-xs text-slate-400">
        {{ i18n.pick(serving()?.label, serving()?.labelHi) }} ·
        <span class="text-gold-300">{{ fmt(m().kcal) }} kcal</span> ·
        <span class="text-sky-300">{{ fmt(m().protein, 1) }} g P</span> · {{ fmt(m().fiber, 1) }} g fib
      </p>
    </div>
    <div class="flex shrink-0 gap-1">
      @if (food().custom) {
        <span class="badge badge-violet">{{ i18n.t("food.mine") }}</span>
      }
      @if (food().fastingOk) {
        <span class="badge badge-gold">{{ i18n.t("food.fastingOk") }}</span>
      }
    </div>
  </button>`,
})
export class FoodResult {
  readonly food = input.required<Food>();
  readonly picked = output<void>();
  protected readonly i18n = inject(I18n);
  protected readonly fmt = fmt;
  protected readonly serving = computed(() => this.food().servings[0]);
  protected readonly m = computed(() => {
    const f = this.food();
    const s = this.serving();
    return s ? macrosForQty(f, f.basis, s.qty) : f;
  });
}

export interface FoodPick {
  food: Food;
  qty: number;
  slot: Slot;
}

/** Search the food database, choose a portion, then hand the choice to the parent. */
@Component({
  selector: "tf-food-search",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Modal, Spinner, DietMark, FoodResult],
  template: `<tf-modal [open]="open()" (closed)="closed.emit()" [title]="title() || i18n.t('plan.addFood')" [wide]="true">
    @if (!selected()) {
      <div class="space-y-3">
        <input autofocus type="search" class="input" [placeholder]="i18n.t('food.searchPlaceholder')" [value]="q()" (input)="q.set($any($event.target).value)" [attr.aria-label]="i18n.t('common.search')" />
        @if (dietType()) {
          <label class="flex cursor-pointer items-center gap-2 text-sm text-slate-300">
            <input type="checkbox" class="check" [checked]="matchDiet()" (change)="matchDiet.set($any($event.target).checked)" />
            {{ i18n.t("food.matchMyDiet") }}
          </label>
        }
        <div class="max-h-[50vh] min-h-[200px] overflow-y-auto rounded-xl border border-white/[0.06] bg-navy-950/40">
          @if (results.isLoading()) {
            <div class="flex justify-center py-10 text-gold-400"><tf-spinner /></div>
          } @else if (results.data()?.items?.length) {
            @for (f of results.data()!.items; track f.id) {
              <tf-food-result [food]="f" (picked)="choose(f)" />
            }
          } @else {
            <p class="px-4 py-10 text-center text-sm text-slate-400">{{ i18n.t("food.noResults") }}</p>
          }
        </div>
      </div>
    } @else {
      @let f = selected()!;
      <div class="space-y-4">
        <button type="button" class="text-xs font-bold text-gold-300" (click)="selected.set(null)">← {{ i18n.t("common.back") }}</button>
        <div class="flex items-center gap-2">
          <tf-diet-mark [diet]="f.diet" />
          <h3 class="text-lg font-bold text-white">{{ i18n.pick(f.name, f.nameHi) }}</h3>
        </div>
        <div class="flex flex-wrap gap-2">
          @for (s of f.servings; track s.label) {
            <button type="button" class="chip py-1.5 text-xs" [attr.aria-pressed]="qty() === s.qty" (click)="qty.set(s.qty)">{{ i18n.pick(s.label, s.labelHi) }}</button>
          }
        </div>
        <div class="grid gap-4 sm:grid-cols-2">
          <div>
            <label class="label" for="fs-qty">{{ i18n.t("food.quantity") }} ({{ unit() }})</label>
            <input id="fs-qty" class="input" inputmode="decimal" [value]="qty()" (input)="qty.set(num($any($event.target).value))" />
          </div>
          @if (showSlot()) {
            <div>
              <label class="label" for="fs-slot">{{ i18n.t("food.serving") }}</label>
              <select id="fs-slot" class="input" [value]="slot()" (change)="slot.set($any($event.target).value)">
                @for (s of slots; track s) {
                  <option [value]="s" [selected]="s === slot()">{{ i18n.t("slot." + s) }}</option>
                }
              </select>
            </div>
          }
        </div>
        @if (macros(); as m) {
          <div class="grid grid-cols-4 gap-2 rounded-xl border border-white/[0.06] bg-navy-950/50 p-3 text-center text-xs">
            <div><p class="text-slate-400">{{ i18n.t("common.kcal") }}</p><p class="text-base font-extrabold text-gold-300">{{ fmt(m.kcal) }}</p></div>
            <div><p class="text-slate-400">{{ i18n.t("common.protein") }}</p><p class="text-base font-extrabold text-sky-300">{{ fmt(m.protein, 1) }}g</p></div>
            <div><p class="text-slate-400">{{ i18n.t("common.carbs") }}</p><p class="text-base font-extrabold text-gold-200">{{ fmt(m.carbs, 1) }}g</p></div>
            <div><p class="text-slate-400">{{ i18n.t("common.fiber") }}</p><p class="text-base font-extrabold text-lime-300">{{ fmt(m.fiber, 1) }}g</p></div>
          </div>
        }
        <button type="button" class="btn btn-gold w-full" [disabled]="!(qty() > 0) || busy()" (click)="confirm()">
          @if (busy()) {
            <tf-spinner size="h-4 w-4" />
          }
          {{ i18n.t("common.add") }}
        </button>
      </div>
    }
  </tf-modal>`,
})
export class FoodSearch {
  readonly open = input(false);
  readonly title = input("");
  readonly defaultSlot = input<Slot>("breakfast");
  readonly showSlot = input(true);
  readonly dietType = input<string | undefined>(undefined);
  readonly allergies = input<string[]>([]);
  /** Async handler; the dialog closes once it resolves. */
  readonly onPick = input.required<(p: FoodPick) => Promise<unknown> | void>();
  readonly closed = output<void>();

  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  protected readonly fmt = fmt;
  protected readonly slots = SLOTS;
  protected readonly num = (v: string) => Number(v.replace(/[^\d.]/g, "")) || 0;
  protected readonly q = signal("");
  protected readonly matchDiet = signal(true);
  protected readonly selected = signal<Food | null>(null);
  protected readonly qty = signal(100);
  protected readonly slot = signal<Slot>("breakfast");
  protected readonly busy = signal(false);
  private readonly dq = debounced(this.q);

  private readonly qs = computed(() => {
    const p = new URLSearchParams({ q: this.dq(), limit: "25" });
    if (this.matchDiet() && this.dietType()) p.set("dietType", this.dietType()!);
    if (this.matchDiet() && this.allergies().length) p.set("excludeAllergens", this.allergies().join(","));
    return p.toString();
  });
  protected readonly results = this.data.foods(this.qs, () => this.open() && !this.selected());
  protected readonly unit = computed(() => {
    const f = this.selected();
    return f ? unitShort(f.basis, f.pieceName) : "";
  });
  protected readonly macros = computed<Macros | null>(() => {
    const f = this.selected();
    return f ? macrosForQty(f, f.basis, this.qty()) : null;
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const s = this.defaultSlot();
      untracked(() => {
        this.selected.set(null);
        this.q.set("");
        this.slot.set(s);
      });
    });
  }

  protected choose(f: Food) {
    this.selected.set(f);
    this.qty.set(f.servings[0]?.qty ?? (f.basis === "piece" ? 1 : 100));
  }

  protected async confirm() {
    const food = this.selected();
    if (!food) return;
    this.busy.set(true);
    try {
      await this.onPick()({ food, qty: this.qty(), slot: this.slot() });
      this.closed.emit();
    } catch {
      /* the handler shows its own error */
    } finally {
      this.busy.set(false);
    }
  }
}

/** Consumed vs target: calories, protein, carbs, fat (+ fibre) tiles. */
@Component({
  selector: "tf-macros",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
    @for (x of tiles(); track x.key) {
      <div class="panel p-3.5">
        <div class="flex items-baseline justify-between text-xs font-bold">
          <span [class]="x.text">{{ x.label }}</span>
          <span class="text-slate-400">{{ x.pct }}%</span>
        </div>
        <p class="mt-1 text-lg font-extrabold text-white">
          {{ fmt(x.v) }}<span class="text-xs font-semibold text-slate-400"> / {{ fmt(x.max) }} {{ x.unit }}</span>
        </p>
        <div class="track mt-2"><span [class]="x.bar" [style.width.%]="min(100, x.pct)"></span></div>
      </div>
    }
  </div>`,
})
export class MacroSummary {
  readonly totals = input.required<Macros>();
  readonly targets = input.required<{ calories: number; protein: number; carbs?: number; fat?: number; fiber: number }>();
  protected readonly i18n = inject(I18n);
  protected readonly fmt = fmt;
  protected readonly min = Math.min;
  protected readonly tiles = computed(() => {
    const t = this.totals();
    const g = this.targets();
    const kcalPct = pct(t.kcal, g.calories);
    const rows = [
      { key: "kcal", label: this.i18n.t("common.calories"), v: t.kcal, max: g.calories, unit: this.i18n.t("common.kcal"), text: "text-gold-300", bar: kcalPct > 108 ? "bg-rose-400" : "bg-gradient-to-r from-gold-300 to-gold-600" },
      { key: "p", label: this.i18n.t("common.protein"), v: t.protein, max: g.protein, unit: "g", text: "text-sky-300", bar: "bg-sky-400" },
      g.carbs
        ? { key: "c", label: this.i18n.t("common.carbs"), v: t.carbs, max: g.carbs, unit: "g", text: "text-gold-200", bar: "bg-gold-300" }
        : { key: "fib", label: this.i18n.t("common.fiber"), v: t.fiber, max: g.fiber, unit: "g", text: "text-lime-300", bar: "bg-lime-400" },
      g.fat
        ? { key: "f", label: this.i18n.t("common.fat"), v: t.fat, max: g.fat, unit: "g", text: "text-emerald-300", bar: "bg-emerald-400" }
        : { key: "fib2", label: this.i18n.t("common.fiber"), v: t.fiber, max: g.fiber, unit: "g", text: "text-lime-300", bar: "bg-lime-400" },
    ];
    return rows.map((r) => ({ ...r, pct: pct(r.v, r.max) }));
  });
}

@Component({
  selector: "tf-targets",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@let tg = targets();
    <div class="space-y-4">
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div class="panel p-3"><p class="text-xs font-bold text-gold-300">{{ i18n.t("common.calories") }}</p><p class="mt-1 text-2xl font-black text-white">{{ fmt(tg.calories) }} <span class="text-xs font-semibold text-slate-400">{{ i18n.t("common.kcal") }}</span></p></div>
        <div class="panel p-3"><p class="text-xs font-bold text-sky-300">{{ i18n.t("common.protein") }}</p><p class="mt-1 text-2xl font-black text-white">{{ tg.protein }} <span class="text-xs font-semibold text-slate-400">g</span></p></div>
        <div class="panel p-3"><p class="text-xs font-bold text-lime-300">{{ i18n.t("common.fiber") }}</p><p class="mt-1 text-2xl font-black text-white">{{ tg.fiber }} <span class="text-xs font-semibold text-slate-400">g</span></p></div>
        <div class="panel p-3"><p class="text-xs font-bold text-cyan-300">{{ i18n.t("common.water") }}</p><p class="mt-1 text-2xl font-black text-white">{{ (tg.waterMl / 1000).toFixed(1) }} <span class="text-xs font-semibold text-slate-400">L</span></p></div>
      </div>
      <div class="flex flex-wrap items-center gap-2 text-sm text-slate-300">
        <span>{{ i18n.t("common.carbs") }} {{ tg.carbs }} g · {{ i18n.t("common.fat") }} {{ tg.fat }} g</span>
        <span aria-hidden="true">·</span>
        <span>{{ i18n.t("tg.bmi") }}: <strong class="text-white">{{ tg.bmi }}</strong> <span class="badge" [class]="bmiTone[tg.bmiCategory]">{{ i18n.t("bmi." + tg.bmiCategory) }}</span></span>
        @if (tg.expectedWeeklyChangeKg !== 0) {
          <span aria-hidden="true">·</span>
          <span>{{ i18n.t("tg.expected") }}: <strong class="text-white">{{ tg.expectedWeeklyChangeKg > 0 ? "+" : "" }}{{ tg.expectedWeeklyChangeKg }}</strong> {{ i18n.t("tg.perWeek") }}</span>
        }
      </div>
      @for (w of warnings(); track w) {
        <div class="alert" [class]="w === 'MEDICAL_SUPERVISION' ? 'alert-warn' : 'alert-info'">{{ i18n.t("warn." + w) }}</div>
      }
    </div>`,
})
export class TargetsCard {
  readonly targets = input.required<Targets>();
  protected readonly i18n = inject(I18n);
  protected readonly fmt = fmt;
  protected readonly bmiTone: Record<Targets["bmiCategory"], string> = { underweight: "badge-gold", normal: "badge-green", overweight: "badge-gold", obese: "badge-rose" };
  protected readonly warnings = computed(() => this.targets().warnings.filter((w) => w !== "SENIOR_PROTEIN_MIN"));
}
