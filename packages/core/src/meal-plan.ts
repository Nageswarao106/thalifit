import { isFoodAllowed, type DietPrefs } from "./diet.js";
import { createRng, weightedPick } from "./random.js";
import { defaultStep, macrosForQty, roundMacros, roundQty, sumMacros } from "./units.js";
import type { CatalogFood, FoodCategory, Macros, MealTemplate, Slot, Zone } from "./types.js";

export interface PlanPrefs extends DietPrefs {
  zones: Zone[];
  cuisines?: string[];
  mealsPerDay: 3 | 4;
  /** Day indexes (0 = Monday) the user observes a vrat/upvas. */
  fastingDays?: number[];
}

export interface GenerateMealPlanInput {
  targets: { calories: number; protein: number };
  mealSplit: Partial<Record<Slot, number>>;
  prefs: PlanPrefs;
  templates: MealTemplate[];
  foods: Map<string, CatalogFood>;
  /** Ordered list of protein-dense foods the generator may add when a day is short on protein. */
  proteinBoosters: string[];
  seed: number;
  days?: number;
}

export interface PlannedItem {
  slug: string;
  name: string;
  nameHi?: string;
  basis: CatalogFood["basis"];
  pieceName?: string;
  gramsPerPiece?: number;
  qty: number;
  step: number;
  per: Macros;
  totals: Macros;
  booster?: boolean;
}

export interface PlannedMeal {
  slot: Slot;
  templateSlug: string | null;
  templateName: string | null;
  items: PlannedItem[];
}

export interface PlannedDay {
  dayIndex: number;
  isFasting: boolean;
  meals: PlannedMeal[];
  totals: Macros;
}

export type PlanWarning =
  | { code: "NO_TEMPLATE"; dayIndex: number; slot: Slot }
  | { code: "FASTING_FALLBACK"; dayIndex: number; slot: Slot }
  | { code: "PROTEIN_SHORT"; dayIndex: number; shortBy: number };

/** Categories whose quantity should not be scaled (garnish, oil, drinks, raw salad). */
const FIXED_CATEGORIES: ReadonlySet<FoodCategory> = new Set(["oil_fat", "condiment", "beverage", "vegetable"]);
const SCALE_MIN = 0.5;
const SCALE_MAX = 1.8;

function toItem(food: CatalogFood, qty: number, booster = false): PlannedItem {
  const step = food.basis === "piece" ? 1 : food.category === "oil_fat" ? 5 : defaultStep(food.basis);
  const q = roundQty(qty, food.basis, step);
  return {
    slug: food.slug,
    name: food.name,
    nameHi: food.nameHi,
    basis: food.basis,
    pieceName: food.pieceName,
    gramsPerPiece: food.gramsPerPiece,
    qty: q,
    step,
    per: { kcal: food.kcal, protein: food.protein, carbs: food.carbs, fat: food.fat, fiber: food.fiber },
    totals: roundMacros(macrosForQty(food, food.basis, q)),
    booster,
  };
}

function rescale(item: PlannedItem, factor: number): PlannedItem {
  const qty = roundQty(item.qty * factor, item.basis, item.step);
  return { ...item, qty, totals: roundMacros(macrosForQty(item.per, item.basis, qty)) };
}

function isScalable(item: PlannedItem, foods: Map<string, CatalogFood>): boolean {
  const f = foods.get(item.slug);
  return !!f && !FIXED_CATEGORIES.has(f.category) && !item.booster;
}

function mealTotals(items: PlannedItem[]): Macros {
  return roundMacros(sumMacros(items.map((i) => i.totals)));
}

export function templateAllowed(
  t: MealTemplate,
  foods: Map<string, CatalogFood>,
  prefs: DietPrefs,
  fasting: boolean,
): boolean {
  return t.items.every((it) => {
    const f = foods.get(it.slug);
    return !!f && isFoodAllowed(f, prefs, { fasting });
  });
}

/**
 * Generates a 7-day Indian meal plan:
 * 1. filters templates by diet/religion/allergy/fasting rules,
 * 2. picks varied templates (regional preference, no back-to-back repeats),
 * 3. scales portions per meal to the user's calorie split,
 * 4. adds a protein booster on days that fall short and trims carbs to compensate.
 * Deterministic for a given seed.
 */
export function generateMealPlan(input: GenerateMealPlanInput): { days: PlannedDay[]; warnings: PlanWarning[] } {
  const rng = createRng(input.seed);
  const { prefs, foods } = input;
  const days = input.days ?? 7;
  const slots = (Object.keys(input.mealSplit) as Slot[]).filter((s) => (input.mealSplit[s] ?? 0) > 0);
  const warnings: PlanWarning[] = [];
  const usage = new Map<string, number>();
  const lastUsed = new Map<Slot, string>();

  const allowedNormal = input.templates.filter((t) => !t.tags?.includes("vrat") && templateAllowed(t, foods, prefs, false));
  const allowedFasting = input.templates.filter(
    (t) => t.tags?.includes("fasting") && templateAllowed(t, foods, prefs, true),
  );
  const boosters = input.proteinBoosters
    .map((s) => foods.get(s))
    .filter((f): f is CatalogFood => !!f && isFoodAllowed(f, prefs));
  const fastingBoosters = boosters.filter((f) => f.fastingOk);

  const out: PlannedDay[] = [];
  for (let d = 0; d < days; d++) {
    const isFasting = prefs.fastingDays?.includes(d) ?? false;
    const meals: PlannedMeal[] = [];

    for (const slot of slots) {
      let pool = (isFasting ? allowedFasting : allowedNormal).filter((t) => t.slot === slot);
      if (isFasting && pool.length === 0) {
        warnings.push({ code: "FASTING_FALLBACK", dayIndex: d, slot });
        pool = allowedNormal.filter((t) => t.slot === slot);
      }
      if (pool.length > 1) {
        const notRepeated = pool.filter((t) => t.slug !== lastUsed.get(slot));
        if (notRepeated.length) pool = notRepeated;
      }
      const weights = pool.map((t) => {
        let w = 1;
        if (t.zones.some((z) => prefs.zones.includes(z))) w += 6;
        if (t.zones.includes("pan_indian")) w += 1;
        if (prefs.cuisines?.length && t.cuisines?.some((c) => prefs.cuisines?.includes(c))) w += 2;
        w /= 1 + 1.5 * (usage.get(t.slug) ?? 0);
        return w;
      });
      const tpl = weightedPick(pool, weights, rng);
      if (!tpl) {
        warnings.push({ code: "NO_TEMPLATE", dayIndex: d, slot });
        meals.push({ slot, templateSlug: null, templateName: null, items: [] });
        continue;
      }
      usage.set(tpl.slug, (usage.get(tpl.slug) ?? 0) + 1);
      lastUsed.set(slot, tpl.slug);

      let items = tpl.items.map((it) => toItem(foods.get(it.slug)!, it.qty));
      const slotTarget = input.targets.calories * (input.mealSplit[slot] ?? 0);
      const fixedKcal = items.filter((i) => !isScalable(i, foods)).reduce((s, i) => s + i.totals.kcal, 0);
      const scalableKcal = items.filter((i) => isScalable(i, foods)).reduce((s, i) => s + i.totals.kcal, 0);
      if (scalableKcal > 0) {
        const factor = Math.min(SCALE_MAX, Math.max(SCALE_MIN, (slotTarget - fixedKcal) / scalableKcal));
        items = items.map((i) => (isScalable(i, foods) ? rescale(i, factor) : i));
      }
      meals.push({ slot, templateSlug: tpl.slug, templateName: tpl.name, items });
    }

    // Protein top-up: up to two boosters, placed in different meals.
    let totals = mealTotals(meals.flatMap((m) => m.items));
    const boosterPool = isFasting ? fastingBoosters : boosters;
    const placement: Slot[] = ["snack", "breakfast", "dinner", "lunch"];
    let added = 0;
    while (added < 2 && boosterPool.length) {
      const proteinGap = input.targets.protein * 0.95 - totals.protein;
      if (proteinGap <= 5) break;
      const present = new Set(meals.flatMap((m) => m.items.map((i) => i.slug)));
      const candidates = boosterPool.filter((b) => !present.has(b.slug));
      if (!candidates.length) break;
      const booster = candidates[Math.floor(rng() * Math.min(3, candidates.length))]!;
      const perUnitProtein = booster.basis === "piece" ? booster.protein : booster.protein / 100;
      const biggestServing = Math.max(...booster.servings.map((s) => s.qty), booster.basis === "piece" ? 1 : 100);
      const qty = Math.min(biggestServing * 1.5, proteinGap / perUnitProtein);
      const target = placement
        .map((s) => meals.find((m) => m.slot === s))
        .find((m) => m && !m.items.some((i) => i.booster));
      if (!target || qty <= 0) break;
      target.items.push(toItem(booster, qty, true));
      totals = mealTotals(meals.flatMap((m) => m.items));
      added++;
    }
    if (added > 0) {
      // Compensate the added energy by trimming scalable items (bounded).
      totals = mealTotals(meals.flatMap((m) => m.items));
      const over = totals.kcal - input.targets.calories;
      if (over > 0) {
        const scalable = meals.flatMap((m) => m.items.filter((i) => isScalable(i, foods)));
        const scalableKcal = scalable.reduce((s, i) => s + i.totals.kcal, 0);
        if (scalableKcal > 0) {
          const factor = Math.max(0.65, 1 - over / scalableKcal);
          for (const m of meals) m.items = m.items.map((i) => (isScalable(i, foods) ? rescale(i, factor) : i));
        }
      }
    }
    totals = mealTotals(meals.flatMap((m) => m.items));
    if (totals.protein < input.targets.protein * 0.8) {
      warnings.push({ code: "PROTEIN_SHORT", dayIndex: d, shortBy: Math.round(input.targets.protein - totals.protein) });
    }
    out.push({ dayIndex: d, isFasting, meals, totals });
  }
  return { days: out, warnings };
}
