import { addDays, macrosForQty, roundMacros, sumMacros, SLOTS, type Basis, type Macros, type Slot } from "@thalifit/core";
import type { DbClient, DbPool } from "@thalifit/shared";

export interface PlanItemRow {
  id: string;
  plan_id: string;
  day_index: number;
  slot: Slot;
  position: number;
  food_id: string | null;
  slug: string;
  name: string;
  name_hi: string | null;
  basis: Basis;
  piece_name: string | null;
  grams_per_piece: number | null;
  step: number;
  qty: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  booster: boolean;
}

export interface MealPlanRow {
  id: string;
  user_id: string;
  week_start: string;
  targets: Record<string, unknown>;
  fasting_days: number[];
  meal_meta: Record<string, { templateSlug: string | null; templateName: string | null; templateNameHi?: string | null }>;
  warnings: unknown[];
  generated_at: Date;
  updated_at: Date;
}

const perOf = (r: { kcal: number; protein: number; carbs: number; fat: number; fiber: number }): Macros => ({
  kcal: Number(r.kcal),
  protein: Number(r.protein),
  carbs: Number(r.carbs),
  fat: Number(r.fat),
  fiber: Number(r.fiber),
});

export function itemDto(r: PlanItemRow) {
  const per = perOf(r);
  const qty = Number(r.qty);
  return {
    id: r.id,
    dayIndex: r.day_index,
    slot: r.slot,
    position: r.position,
    foodId: r.food_id,
    slug: r.slug,
    name: r.name,
    nameHi: r.name_hi,
    basis: r.basis,
    pieceName: r.piece_name,
    gramsPerPiece: r.grams_per_piece === null ? null : Number(r.grams_per_piece),
    step: Number(r.step),
    qty,
    per,
    totals: roundMacros(macrosForQty(per, r.basis, qty)),
    booster: r.booster,
  };
}
export type PlanItemDto = ReturnType<typeof itemDto>;

type Q = DbPool | DbClient;

export async function loadPlan(db: Q, userId: string, weekStart: string) {
  const { rows } = await db.query<MealPlanRow>("SELECT * FROM planner.meal_plans WHERE user_id = $1 AND week_start = $2", [userId, weekStart]);
  const plan = rows[0];
  if (!plan) return null;
  const { rows: items } = await db.query<PlanItemRow>(
    "SELECT * FROM planner.plan_items WHERE plan_id = $1 ORDER BY day_index, slot, position, name",
    [plan.id],
  );
  return planDto(plan, items.map(itemDto));
}

export function planDto(plan: MealPlanRow, items: PlanItemDto[]) {
  const days = Array.from({ length: 7 }, (_, d) => {
    const dayItems = items.filter((i) => i.dayIndex === d);
    const slotsPresent = SLOTS.filter((s) => dayItems.some((i) => i.slot === s) || plan.meal_meta[`${d}:${s}`]);
    const meals = slotsPresent.map((slot) => {
      const its = dayItems.filter((i) => i.slot === slot).sort((a, b) => a.position - b.position);
      const meta = plan.meal_meta[`${d}:${slot}`];
      return {
        slot,
        templateSlug: meta?.templateSlug ?? null,
        templateName: meta?.templateName ?? null,
        templateNameHi: meta?.templateNameHi ?? null,
        items: its,
        totals: roundMacros(sumMacros(its.map((i) => i.totals))),
      };
    });
    return {
      dayIndex: d,
      date: addDays(plan.week_start, d),
      isFasting: plan.fasting_days.includes(d),
      meals,
      totals: roundMacros(sumMacros(dayItems.map((i) => i.totals))),
    };
  });
  return {
    id: plan.id,
    weekStart: plan.week_start,
    targets: plan.targets,
    fastingDays: plan.fasting_days,
    warnings: plan.warnings,
    generatedAt: plan.generated_at,
    updatedAt: plan.updated_at,
    days,
  };
}
export type PlanDto = NonNullable<Awaited<ReturnType<typeof loadPlan>>>;
