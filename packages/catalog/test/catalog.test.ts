import { describe, expect, it } from "vitest";
import { ALLERGENS, DIET_TYPES, FOOD_TAGS, SLOTS, ZONES, isFoodAllowed, templateAllowed } from "@thalifit/core";
import { EXERCISES, FOODS, MEAL_TEMPLATES, PROTEIN_BOOSTERS, foodsBySlug } from "../src/index.js";

const bySlug = foodsBySlug();

/** Energy from macros, counting fibre at ~2 kcal/g (FAO). */
const atwater = (p: number, c: number, f: number, fib: number) => 4 * p + 4 * Math.max(0, c - fib) + 2 * fib + 9 * f;

describe("food catalog data quality", () => {
  it("has a broad catalog", () => {
    expect(FOODS.length).toBeGreaterThanOrEqual(250);
  });

  it("slugs are unique and well-formed", () => {
    const slugs = FOODS.map((f) => f.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const s of slugs) expect(s).toMatch(/^[a-z0-9_]+$/);
  });

  it.each(FOODS.map((f) => [f.slug, f] as const))("%s: energy is consistent with macros", (_slug, f) => {
    const est = atwater(f.protein, f.carbs, f.fat, f.fiber);
    const tolerance = Math.max(15, f.kcal * 0.2);
    expect(Math.abs(est - f.kcal)).toBeLessThanOrEqual(tolerance);
  });

  it("macro values are physically possible", () => {
    for (const f of FOODS) {
      for (const v of [f.kcal, f.protein, f.carbs, f.fat, f.fiber]) expect(v).toBeGreaterThanOrEqual(0);
      if (f.basis !== "piece") expect(f.protein + f.carbs + f.fat).toBeLessThanOrEqual(101);
      expect(f.fiber).toBeLessThanOrEqual(f.carbs + 0.01);
    }
  });

  it("diet classes agree with allergens and tags", () => {
    for (const f of FOODS) {
      if (f.diet === "vegan") {
        expect(f.allergens, f.slug).not.toContain("dairy");
        expect(f.allergens, f.slug).not.toContain("egg");
        expect(f.tags, f.slug).not.toContain("honey");
      }
      if (f.diet !== "nonveg") {
        for (const t of ["fish", "seafood", "poultry", "red_meat", "beef", "pork"] as const) expect(f.tags, f.slug).not.toContain(t);
        expect(f.allergens, f.slug).not.toContain("fish");
        expect(f.allergens, f.slug).not.toContain("shellfish");
      }
      if (f.diet === "egg") expect(f.allergens, f.slug).toContain("egg");
      if (f.tags.includes("fish")) expect(f.allergens, f.slug).toContain("fish");
      if (f.tags.includes("seafood")) expect(f.allergens, f.slug).toContain("shellfish");
      if (f.jainOk) {
        expect(["vegan", "veg"]).toContain(f.diet);
        expect(f.tags.some((t) => t === "onion_garlic" || t === "root_veg" || t === "honey"), f.slug).toBe(false);
      }
      if (f.fastingOk) expect(["vegan", "veg"], f.slug).toContain(f.diet);
    }
  });

  it("uses only known vocab", () => {
    for (const f of FOODS) {
      f.zones.forEach((z) => expect(ZONES).toContain(z));
      f.allergens.forEach((a) => expect(ALLERGENS).toContain(a));
      f.tags.forEach((t) => expect(FOOD_TAGS).toContain(t));
    }
  });

  it("piece foods declare a piece size; everything has servings", () => {
    for (const f of FOODS) {
      if (f.basis === "piece") {
        expect(f.pieceName, f.slug).toBeTruthy();
        expect(f.gramsPerPiece, f.slug).toBeGreaterThan(0);
      }
      expect(f.servings.length, f.slug).toBeGreaterThan(0);
    }
  });

  it("covers every Indian zone and every diet", () => {
    for (const z of ZONES) expect(FOODS.some((f) => f.zones.includes(z)), z).toBe(true);
    expect(FOODS.filter((f) => f.jainOk).length).toBeGreaterThan(40);
    expect(FOODS.filter((f) => f.fastingOk).length).toBeGreaterThan(30);
  });
});

describe("meal templates", () => {
  it("reference existing foods with positive quantities", () => {
    for (const t of MEAL_TEMPLATES) {
      for (const it of t.items) {
        expect(bySlug.has(it.slug), `${t.slug} → ${it.slug}`).toBe(true);
        expect(it.qty).toBeGreaterThan(0);
      }
    }
  });

  it("slugs are unique", () => {
    const s = MEAL_TEMPLATES.map((t) => t.slug);
    expect(new Set(s).size).toBe(s.length);
  });

  it.each(DIET_TYPES)("offer at least 3 options per slot for %s", (dietType) => {
    for (const slot of SLOTS) {
      const n = MEAL_TEMPLATES.filter((t) => t.slot === slot && templateAllowed(t, bySlug, { dietType }, false)).length;
      expect(n, `${dietType}/${slot}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("fasting templates are fully vrat-compliant and cover every slot", () => {
    for (const slot of SLOTS) {
      const fasting = MEAL_TEMPLATES.filter((t) => t.slot === slot && t.tags?.includes("fasting"));
      expect(fasting.length, slot).toBeGreaterThanOrEqual(2);
      for (const t of fasting) for (const it of t.items) expect(bySlug.get(it.slug)!.fastingOk, `${t.slug}/${it.slug}`).toBe(true);
    }
  });

  it("protein boosters exist and are protein-dense", () => {
    for (const s of PROTEIN_BOOSTERS) {
      const f = bySlug.get(s)!;
      expect(f, s).toBeDefined();
      expect((f.protein * 4) / Math.max(1, f.kcal), s).toBeGreaterThan(0.2);
    }
    expect(PROTEIN_BOOSTERS.some((s) => isFoodAllowed(bySlug.get(s)!, { dietType: "vegan" }))).toBe(true);
  });
});

describe("exercise library", () => {
  it("unique slugs and every pattern used by splits has a home and a gym option", () => {
    const s = EXERCISES.map((e) => e.slug);
    expect(new Set(s).size).toBe(s.length);
    const needed = ["squat", "hinge", "h_push", "h_pull", "v_pull", "core", "cardio", "glute", "lunge"] as const;
    for (const p of needed) {
      expect(EXERCISES.some((e) => e.pattern === p && e.settings.includes("home")), `home ${p}`).toBe(true);
      expect(EXERCISES.some((e) => e.pattern === p && e.settings.includes("gym")), `gym ${p}`).toBe(true);
    }
  });
});
