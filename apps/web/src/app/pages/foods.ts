import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from "@angular/core";
import { FOOD_CATEGORIES, ZONES, macrosForQty } from "@thalifit/core";
import { api, errorMessage, fieldErrors } from "../core/api";
import { Data } from "../core/data";
import { fmt } from "../core/format";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import type { Food } from "../core/types";
import { DietMark, Modal, Spinner, debounced } from "../ui/basics";

const PAGE = 30;
const pretty = (s: string) => s.replace(/_/g, " ");

@Component({
  selector: "tf-food-detail",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Modal, DietMark, Spinner],
  template: `@let f = food();
    <tf-modal [open]="true" [title]="i18n.pick(f.name, f.nameHi)" [wide]="true" (closed)="closed.emit()">
      <div class="space-y-4">
        <div class="flex flex-wrap items-center gap-2">
          <tf-diet-mark [diet]="f.diet" />
          <span class="badge badge-slate capitalize">{{ pretty(f.category) }}</span>
          @if (f.jainOk) {
            <span class="badge badge-green">{{ i18n.t("food.jainOk") }}</span>
          }
          @if (f.fastingOk) {
            <span class="badge badge-gold">{{ i18n.t("food.fastingOk") }}</span>
          }
          @for (a of f.allergens; track a) {
            <span class="badge badge-rose">{{ i18n.t("al." + a) }}</span>
          }
        </div>
        @if (f.aliases.length) {
          <p class="text-xs text-slate-400">{{ f.aliases.join(" · ") }}</p>
        }
        <div class="overflow-x-auto rounded-xl border border-white/[0.08]">
          <table class="table">
            <thead>
              <tr>
                <th>{{ i18n.t("food.serving") }}</th>
                <th class="text-right!">kcal</th>
                <th class="text-right!">{{ i18n.t("common.protein") }}</th>
                <th class="text-right!">{{ i18n.t("common.carbs") }}</th>
                <th class="text-right!">{{ i18n.t("common.fat") }}</th>
                <th class="text-right!">{{ i18n.t("common.fiber") }}</th>
              </tr>
            </thead>
            <tbody>
              @for (r of rows(); track r.label) {
                <tr>
                  <td class="font-semibold text-slate-200">{{ r.label }}</td>
                  <td class="text-right font-extrabold text-gold-300">{{ fmt(r.m.kcal) }}</td>
                  <td class="text-right text-sky-300">{{ fmt(r.m.protein, 1) }} g</td>
                  <td class="text-right">{{ fmt(r.m.carbs, 1) }} g</td>
                  <td class="text-right">{{ fmt(r.m.fat, 1) }} g</td>
                  <td class="text-right text-lime-300">{{ fmt(r.m.fiber, 1) }} g</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (f.custom) {
          <div class="flex justify-end">
            <button type="button" class="btn btn-danger btn-sm" [disabled]="busy()" (click)="remove()">
              @if (busy()) {
                <tf-spinner size="h-4 w-4" />
              }
              {{ i18n.t("common.delete") }}
            </button>
          </div>
        }
      </div>
    </tf-modal>`,
})
export class FoodDetail {
  readonly food = input.required<Food>();
  readonly closed = output<void>();
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly fmt = fmt;
  protected readonly pretty = pretty;
  protected readonly busy = signal(false);
  protected readonly rows = computed(() => {
    const f = this.food();
    const base = f.basis === "piece" ? `1 ${f.pieceName ?? "pc"}${f.gramsPerPiece ? ` (~${f.gramsPerPiece} g)` : ""}` : f.basis.replace("100", "100 ");
    return [{ label: base, qty: f.basis === "piece" ? 1 : 100 }, ...f.servings.map((s) => ({ label: this.i18n.pick(s.label, s.labelHi), qty: s.qty }))].map((s) => ({
      label: s.label,
      m: macrosForQty(f, f.basis, s.qty),
    }));
  });

  protected async remove() {
    this.busy.set(true);
    try {
      await api(`/v1/foods/${this.food().id}`, { method: "DELETE" });
      void this.data.qc.invalidate(["foods"]);
      this.closed.emit();
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: "tf-custom-food",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Modal, Spinner],
  template: `<tf-modal [open]="open()" [title]="i18n.t('food.custom')" [wide]="true" (closed)="closed.emit()">
    <form class="space-y-4" (submit)="$event.preventDefault(); create()">
      @if (error()) {
        <div class="alert alert-error" role="alert">{{ error() }}</div>
      }
      <div>
        <label class="label" for="cf-name">{{ i18n.t("food.name") }}</label>
        <input id="cf-name" class="input" required maxlength="80" placeholder="Maa ki dal" [value]="f().name" (input)="set('name', $any($event.target).value)" />
        @if (errors()["name"]; as e) {
          <p class="field-error">{{ e }}</p>
        }
      </div>
      <div class="grid gap-3 sm:grid-cols-3">
        <div>
          <label class="label" for="cf-diet">{{ i18n.t("f.diet") }}</label>
          <select id="cf-diet" class="input" (change)="set('diet', $any($event.target).value)">
            @for (o of dietOpts; track o.v) {
              <option [value]="o.v" [selected]="o.v === f().diet">{{ o.l }}</option>
            }
          </select>
        </div>
        <div>
          <label class="label" for="cf-basis">{{ i18n.t("food.basis") }}</label>
          <select id="cf-basis" class="input" (change)="set('basis', $any($event.target).value)">
            @for (o of basisOpts; track o.v) {
              <option [value]="o.v" [selected]="o.v === f().basis">{{ o.l }}</option>
            }
          </select>
        </div>
        @if (f().basis === "piece") {
          <div>
            <label class="label" for="cf-piece">{{ i18n.t("food.pieceName") }}</label>
            <input id="cf-piece" class="input" maxlength="20" [value]="f().pieceName" (input)="set('pieceName', $any($event.target).value)" />
          </div>
        }
      </div>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
        @for (n of nutrients(); track n.k) {
          <div>
            <label class="label" [for]="'cf-' + n.k">{{ n.label }}</label>
            <input [id]="'cf-' + n.k" class="input" inputmode="decimal" [required]="n.k !== 'fiber'" [value]="f()[n.k]" (input)="set(n.k, decimal($any($event.target).value))" />
          </div>
        }
      </div>
      <div class="flex flex-wrap gap-5 text-sm text-slate-300">
        <label class="flex items-center gap-2"><input type="checkbox" class="check" [checked]="f().jainOk" (change)="set('jainOk', $any($event.target).checked)" /> {{ i18n.t("food.jainOk") }}</label>
        <label class="flex items-center gap-2"><input type="checkbox" class="check" [checked]="f().fastingOk" (change)="set('fastingOk', $any($event.target).checked)" /> {{ i18n.t("food.fastingOk") }}</label>
      </div>
      <button type="submit" class="btn btn-gold w-full" [disabled]="busy() || !f().name || !f().kcal">
        @if (busy()) {
          <tf-spinner size="h-4 w-4" />
        }
        {{ i18n.t("common.save") }}
      </button>
    </form>
  </tf-modal>`,
})
export class CustomFood {
  readonly open = input(false);
  readonly closed = output<void>();
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  protected readonly decimal = (s: string) => s.replace(/[^\d.]/g, "");
  private readonly blank = { name: "", diet: "veg", basis: "100g", pieceName: "", kcal: "", protein: "", carbs: "", fat: "", fiber: "", jainOk: false, fastingOk: false };
  protected readonly f = signal({ ...this.blank });
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly dietOpts = [
    { v: "vegan", l: "Vegan" },
    { v: "veg", l: "Veg" },
    { v: "egg", l: "Egg" },
    { v: "nonveg", l: "Non-veg" },
  ];
  protected readonly basisOpts = [
    { v: "100g", l: "100 g" },
    { v: "100ml", l: "100 ml" },
    { v: "piece", l: "1 piece" },
  ];
  protected readonly nutrients = computed(() => [
    { k: "kcal" as const, label: "kcal" },
    { k: "protein" as const, label: `${this.i18n.t("common.protein")} g` },
    { k: "carbs" as const, label: `${this.i18n.t("common.carbs")} g` },
    { k: "fat" as const, label: `${this.i18n.t("common.fat")} g` },
    { k: "fiber" as const, label: `${this.i18n.t("common.fiber")} g` },
  ]);

  protected set(k: string, v: string | boolean) {
    this.f.update((f) => ({ ...f, [k]: v }));
  }

  protected async create() {
    const f = this.f();
    this.busy.set(true);
    this.error.set(null);
    this.errors.set({});
    try {
      await api("/v1/foods", {
        method: "POST",
        body: {
          name: f.name,
          diet: f.diet,
          basis: f.basis,
          pieceName: f.basis === "piece" ? f.pieceName : undefined,
          kcal: Number(f.kcal),
          protein: Number(f.protein),
          carbs: Number(f.carbs),
          fat: Number(f.fat),
          fiber: Number(f.fiber || 0),
          jainOk: f.jainOk,
          fastingOk: f.fastingOk,
        },
      });
      void this.data.qc.invalidate(["foods"]);
      this.f.set({ ...this.blank });
      this.closed.emit();
    } catch (e) {
      this.errors.set(fieldErrors(e));
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}

@Component({
  selector: "tf-foods",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DietMark, Spinner, FoodDetail, CustomFood],
  template: `
    <div class="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 class="text-3xl font-black tracking-tight text-white">{{ i18n.t("nav.foods") }}</h1>
        @if (res.data()) {
          <p class="mt-1 text-sm text-slate-400">{{ total() }} {{ i18n.t("ui.dishes") }}</p>
        }
      </div>
      <button type="button" class="btn btn-gold" (click)="creating.set(true)">＋ {{ i18n.t("food.custom") }}</button>
    </div>

    <section class="card mb-5 space-y-3 p-4">
      <div class="relative">
        <span class="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500" aria-hidden="true">🔍</span>
        <input type="search" class="input pl-9" [placeholder]="i18n.t('food.searchPlaceholder')" [value]="q()" (input)="reset(q, $any($event.target).value)" [attr.aria-label]="i18n.t('common.search')" />
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select class="input w-auto max-w-[11rem] capitalize" aria-label="category" (change)="reset(category, $any($event.target).value)">
          <option value="">{{ i18n.t("food.allCategories") }}</option>
          @for (c of categories; track c) {
            <option [value]="c" [selected]="c === category()">{{ pretty(c) }}</option>
          }
        </select>
        <select class="input w-auto max-w-[13rem]" aria-label="region" (change)="reset(zone, $any($event.target).value)">
          <option value="">{{ i18n.t("food.allRegions") }}</option>
          @for (z of zones; track z) {
            <option [value]="z" [selected]="z === zone()">{{ i18n.t("zone." + z) }}</option>
          }
        </select>
        <button type="button" class="chip py-1.5 text-xs" [attr.aria-pressed]="vrat()" (click)="reset(vrat, !vrat())">🪔 {{ i18n.t("food.vratOnly") }}</button>
        <button type="button" class="chip py-1.5 text-xs" [attr.aria-pressed]="matchDiet()" (click)="reset(matchDiet, !matchDiet())">✓ {{ i18n.t("food.matchMyDiet") }}</button>
        <button type="button" class="chip py-1.5 text-xs" [attr.aria-pressed]="mine()" (click)="reset(mine, !mine())">★ {{ i18n.t("food.mine") }}</button>
      </div>
    </section>

    @if (res.isLoading()) {
      <div class="flex justify-center py-16 text-gold-400"><tf-spinner size="h-8 w-8" /></div>
    } @else if (res.data()?.items?.length) {
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" [class.opacity-60]="res.fetching()">
        @for (f of res.data()!.items; track f.id) {
          @let s = f.servings[0];
          @let m = cardMacros(f);
          <button type="button" class="card group flex flex-col p-4 text-left transition hover:-translate-y-0.5 hover:shadow-glow" (click)="detail.set(f)">
            <div class="flex items-center gap-2">
              <tf-diet-mark [diet]="f.diet" />
              <span class="eyebrow truncate">{{ pretty(f.category) }}</span>
              @if (f.custom) {
                <span class="badge badge-violet ml-auto">{{ i18n.t("food.mine") }}</span>
              } @else if (f.fastingOk) {
                <span class="badge badge-gold ml-auto">🪔</span>
              }
            </div>
            <h2 class="mt-2 line-clamp-2 font-extrabold text-white group-hover:text-gold-200">{{ i18n.pick(f.name, f.nameHi) }}</h2>
            <p class="mt-0.5 truncate text-xs text-slate-400">{{ i18n.pick(s?.label, s?.labelHi) }}</p>
            <div class="mt-auto flex flex-wrap gap-x-3 gap-y-1 pt-3">
              <span class="macro-chip text-gold-300">🔥 {{ fmt(m.kcal) }}</span>
              <span class="macro-chip text-sky-300">◎ {{ fmt(m.protein, 1) }}g P</span>
              <span class="macro-chip text-gold-200">{{ fmt(m.carbs, 1) }}g C</span>
              <span class="macro-chip text-emerald-300">{{ fmt(m.fat, 1) }}g F</span>
            </div>
          </button>
        }
      </div>
    } @else {
      <div class="card py-14 text-center text-sm text-slate-400">{{ i18n.t("food.noResults") }}</div>
    }

    @if (total() > page) {
      <div class="mt-5 flex items-center justify-center gap-3 text-sm">
        <button type="button" class="btn btn-dark btn-sm" [disabled]="offset() === 0" (click)="offset.set(max(0, offset() - page))">←</button>
        <span class="text-slate-300">{{ offset() + 1 }}–{{ min(total(), offset() + page) }} {{ i18n.t("common.of") }} {{ total() }}</span>
        <button type="button" class="btn btn-dark btn-sm" [disabled]="offset() + page >= total()" (click)="offset.set(offset() + page)">→</button>
      </div>
    }

    @if (detail(); as f) {
      <tf-food-detail [food]="f" (closed)="detail.set(null)" />
    }
    <tf-custom-food [open]="creating()" (closed)="creating.set(false)" />
  `,
})
export class FoodsPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly profile = this.data.profile();
  protected readonly fmt = fmt;
  protected readonly pretty = pretty;
  protected readonly min = Math.min;
  protected readonly max = Math.max;
  protected readonly page = PAGE;
  protected readonly categories = FOOD_CATEGORIES;
  protected readonly zones = ZONES;
  protected readonly q = signal("");
  protected readonly category = signal("");
  protected readonly zone = signal("");
  protected readonly vrat = signal(false);
  protected readonly mine = signal(false);
  protected readonly matchDiet = signal(false);
  protected readonly offset = signal(0);
  protected readonly detail = signal<Food | null>(null);
  protected readonly creating = signal(false);
  private readonly dq = debounced(this.q);

  private readonly qs = computed(() => {
    const p = new URLSearchParams({ q: this.dq(), limit: String(PAGE), offset: String(this.offset()) });
    if (this.category()) p.set("category", this.category());
    if (this.zone()) p.set("zone", this.zone());
    if (this.vrat()) p.set("fasting", "true");
    if (this.mine()) p.set("mine", "true");
    const diet = this.profile.data()?.profile?.preferences.dietType;
    if (this.matchDiet() && diet) p.set("dietType", diet);
    return p.toString();
  });
  protected readonly res = this.data.foods(this.qs);
  protected readonly total = computed(() => this.res.data()?.total ?? 0);

  protected cardMacros(f: Food) {
    const s = f.servings[0];
    return s ? macrosForQty(f, f.basis, s.qty) : f;
  }

  /** Change a filter and go back to the first page. */
  protected reset<T>(sig: { set(v: T): void }, v: T) {
    sig.set(v);
    this.offset.set(0);
  }
}
