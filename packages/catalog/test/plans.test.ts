import { describe, expect, it } from "vitest";
import { EXERCISES, MEAL_TEMPLATES, PROTEIN_BOOSTERS, foodsBySlug } from "../src/index.js";
import {
  DIET_TYPES,
  computeTargets,
  currentStreak,
  generateMealPlan,
  generateWorkoutPlan,
  isFoodAllowed,
  movingAverage,
  changeOver,
  type DietType,
  type PlanPrefs,
} from "@thalifit/core";

const foods = foodsBySlug();
const targets = computeTargets({
  sex: "male",
  age: 30,
  heightCm: 178,
  weightKg: 97,
  activity: "moderate",
  goal: "lose",
  pace: "fast",
  workoutDaysPerWeek: 5,
});

function plan(prefs: Partial<PlanPrefs> & { dietType: DietType }, seed = 42) {
  return generateMealPlan({
    targets,
    mealSplit: targets.mealSplit,
    prefs: { zones: ["north"], mealsPerDay: 4, ...prefs },
    templates: MEAL_TEMPLATES,
    foods,
    proteinBoosters: PROTEIN_BOOSTERS,
    seed,
  });
}

describe("generateMealPlan", () => {
  it.each(DIET_TYPES)("produces a full, rule-compliant week for %s", (dietType) => {
    const { days, warnings } = plan({ dietType });
    expect(days).toHaveLength(7);
    expect(warnings.filter((w) => w.code === "NO_TEMPLATE")).toEqual([]);
    for (const d of days) {
      expect(d.meals.map((m) => m.slot)).toEqual(["breakfast", "lunch", "snack", "dinner"]);
      for (const item of d.meals.flatMap((m) => m.items)) {
        expect(isFoodAllowed(foods.get(item.slug)!, { dietType }), `${dietType}: ${item.slug}`).toBe(true);
        expect(item.qty).toBeGreaterThan(0);
      }
      // energy within ±20% of target for every diet
      expect(Math.abs(d.totals.kcal - targets.calories) / targets.calories, `${dietType} day ${d.dayIndex}`).toBeLessThan(0.2);
    }
  });

  it("keeps energy close to target for common diets (±12%)", () => {
    for (const dietType of ["vegetarian", "eggetarian", "non_vegetarian"] as const) {
      const { days } = plan({ dietType, zones: ["south"] });
      for (const d of days) expect(Math.abs(d.totals.kcal - targets.calories) / targets.calories).toBeLessThan(0.12);
    }
  });

  it("meets most of the protein target with boosters", () => {
    const { days } = plan({ dietType: "eggetarian" });
    const avgProtein = days.reduce((s, d) => s + d.totals.protein, 0) / 7;
    expect(avgProtein).toBeGreaterThan(targets.protein * 0.8);
  });

  it("is deterministic for a seed and varies across seeds", () => {
    const a = JSON.stringify(plan({ dietType: "vegetarian" }, 7));
    const b = JSON.stringify(plan({ dietType: "vegetarian" }, 7));
    const c = JSON.stringify(plan({ dietType: "vegetarian" }, 8));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it("does not repeat the same template on consecutive days", () => {
    const { days } = plan({ dietType: "vegetarian" });
    for (let i = 1; i < days.length; i++) {
      for (const slot of ["breakfast", "lunch", "dinner"] as const) {
        const prev = days[i - 1]!.meals.find((m) => m.slot === slot)!.templateSlug;
        const cur = days[i]!.meals.find((m) => m.slot === slot)!.templateSlug;
        expect(cur).not.toBe(prev);
      }
    }
  });

  it("serves only vrat foods on fasting days", () => {
    const { days } = plan({ dietType: "vegetarian", fastingDays: [1, 3] });
    for (const d of days.filter((x) => x.isFasting)) {
      for (const item of d.meals.flatMap((m) => m.items)) expect(foods.get(item.slug)!.fastingOk, item.slug).toBe(true);
    }
  });

  it("respects allergies (peanut, dairy)", () => {
    const { days } = plan({ dietType: "vegetarian", allergies: ["peanut", "dairy"] });
    for (const item of days.flatMap((d) => d.meals.flatMap((m) => m.items))) {
      const f = foods.get(item.slug)!;
      expect(f.allergens).not.toContain("peanut");
      expect(f.allergens).not.toContain("dairy");
    }
  });

  it("prefers the user's region", () => {
    const { days } = plan({ dietType: "vegetarian", zones: ["south"] });
    const southy = days.flatMap((d) => d.meals).filter((m) => {
      const t = MEAL_TEMPLATES.find((x) => x.slug === m.templateSlug);
      return t?.zones.includes("south");
    }).length;
    expect(southy).toBeGreaterThan(14);
  });

  it("supports 3 meals per day", () => {
    const t3 = computeTargets({ sex: "female", age: 40, heightCm: 158, weightKg: 70, activity: "light", goal: "lose", pace: "slow", workoutDaysPerWeek: 3, mealsPerDay: 3 });
    const { days } = generateMealPlan({
      targets: t3,
      mealSplit: t3.mealSplit,
      prefs: { dietType: "jain", zones: ["west"], mealsPerDay: 3 },
      templates: MEAL_TEMPLATES,
      foods,
      proteinBoosters: PROTEIN_BOOSTERS,
      seed: 1,
    });
    expect(days[0]!.meals.map((m) => m.slot)).toEqual(["breakfast", "lunch", "dinner"]);
  });
});

describe("generateWorkoutPlan", () => {
  it.each([2, 3, 4, 5, 6])("builds a %i-day gym schedule with rest/recovery days", (daysPerWeek) => {
    const p = generateWorkoutPlan({ setting: "gym", experience: "intermediate", daysPerWeek, goal: "lose", exercises: EXERCISES, seed: 3 });
    expect(p).toHaveLength(7);
    expect(p.filter((d) => d.kind === "strength" || d.kind === "cardio").length).toBe(daysPerWeek);
    for (const d of p.filter((x) => x.kind === "strength")) expect(d.exercises.length).toBeGreaterThanOrEqual(4);
  });

  it("home plans only use home-capable exercises", () => {
    const p = generateWorkoutPlan({ setting: "home", experience: "beginner", daysPerWeek: 3, goal: "maintain", exercises: EXERCISES, seed: 9 });
    const homeSlugs = new Set(EXERCISES.filter((e) => e.settings.includes("home")).map((e) => e.slug));
    for (const e of p.flatMap((d) => d.exercises)) expect(homeSlugs.has(e.slug), e.slug).toBe(true);
  });

  it("avoids exercises flagged for the user's limitations", () => {
    const p = generateWorkoutPlan({ setting: "gym", experience: "advanced", daysPerWeek: 6, goal: "gain", limitations: ["knee", "lower_back"], exercises: EXERCISES, seed: 5 });
    const avoid = new Set(EXERCISES.filter((e) => e.avoidFor.some((l) => l === "knee" || l === "lower_back")).map((e) => e.slug));
    for (const e of p.flatMap((d) => d.exercises)) expect(avoid.has(e.slug), e.slug).toBe(false);
  });

  it("beginners never get advanced exercises", () => {
    const p = generateWorkoutPlan({ setting: "gym", experience: "beginner", daysPerWeek: 4, goal: "gain", exercises: EXERCISES, seed: 11 });
    const advanced = new Set(EXERCISES.filter((e) => e.level !== "beginner").map((e) => e.slug));
    for (const e of p.flatMap((d) => d.exercises)) expect(advanced.has(e.slug), e.slug).toBe(false);
  });

  it("yoga & walking users get yoga sessions", () => {
    const p = generateWorkoutPlan({ setting: "yoga_walk", experience: "beginner", daysPerWeek: 4, goal: "maintain", exercises: EXERCISES, seed: 2 });
    expect(p.filter((d) => d.focus === "yoga_flow")).toHaveLength(4);
  });
});

describe("progress helpers", () => {
  it("moving average and change", () => {
    const pts = [
      { date: "2026-12-01", weightKg: 97 },
      { date: "2026-12-03", weightKg: 96.6 },
      { date: "2026-12-08", weightKg: 96.0 },
    ];
    expect(movingAverage(pts)[1]!.weightKg).toBeCloseTo(96.8, 1);
    expect(changeOver(pts, 7)).toBe(-1);
  });
  it("streak counts consecutive days ending today or yesterday", () => {
    expect(currentStreak(["2026-12-05", "2026-12-06", "2026-12-07"], "2026-12-07")).toBe(3);
    expect(currentStreak(["2026-12-05", "2026-12-06"], "2026-12-07")).toBe(2);
    expect(currentStreak(["2026-12-04"], "2026-12-07")).toBe(0);
  });
});
