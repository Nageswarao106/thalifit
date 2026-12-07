import { describe, expect, it } from "vitest";
import { ageFromDob, bmiCategoryAsian, bmrMifflin, computeTargets, referenceWeightKg, type TargetInput } from "../src/index.js";

const base: TargetInput = {
  sex: "male",
  age: 30,
  heightCm: 178,
  weightKg: 97,
  activity: "moderate",
  goal: "lose",
  pace: "moderate",
  workoutDaysPerWeek: 5,
};

describe("bmrMifflin", () => {
  it("matches the published equation for men and women", () => {
    expect(bmrMifflin("male", 97, 178, 30)).toBeCloseTo(1937.5, 1);
    expect(bmrMifflin("female", 60, 160, 30)).toBeCloseTo(1289, 0);
  });
});

describe("Asian-Indian BMI categories", () => {
  it.each([
    [18.4, "underweight"],
    [22.9, "normal"],
    [23, "overweight"],
    [24.9, "overweight"],
    [25, "obese"],
  ] as const)("BMI %s → %s", (bmi, cat) => {
    expect(bmiCategoryAsian(bmi)).toBe(cat);
  });
});

describe("computeTargets", () => {
  it("creates a moderate deficit for the reference user (30M, 97 kg, 178 cm)", () => {
    const t = computeTargets(base);
    expect(t.tdee).toBe(3003);
    expect(t.calories).toBe(2450); // 3003 − 550 (0.5 kg/week)
    expect(t.expectedWeeklyChangeKg).toBeCloseTo(-0.5, 1);
    expect(t.bmiCategory).toBe("obese");
    // protein on adjusted weight (~81.6 kg × 1.8)
    expect(t.protein).toBeGreaterThanOrEqual(140);
    expect(t.protein).toBeLessThanOrEqual(155);
    expect(t.fiber).toBeGreaterThanOrEqual(30);
    // macros add back up to calories (±3%)
    const kcal = t.protein * 4 + t.carbs * 4 + t.fat * 9;
    expect(Math.abs(kcal - t.calories) / t.calories).toBeLessThan(0.03);
  });

  it("caps aggressive deficits at 25% of TDEE", () => {
    const t = computeTargets({ ...base, activity: "sedentary", pace: "fast", weightKg: 60, heightCm: 165 });
    expect(t.tdee - t.calories).toBeLessThanOrEqual(Math.ceil(t.tdee * 0.25) + 10);
    expect(t.warnings).toContain("DEFICIT_CAPPED");
  });

  it("never goes below the safety floor", () => {
    const t = computeTargets({ ...base, sex: "female", weightKg: 48, heightCm: 150, age: 55, activity: "sedentary", pace: "fast" });
    expect(t.calories).toBeGreaterThanOrEqual(1200);
  });

  it("refuses minors", () => {
    expect(() => computeTargets({ ...base, age: 16 })).toThrow(RangeError);
  });

  it("removes the deficit during pregnancy and flags medical supervision", () => {
    const t = computeTargets({ ...base, sex: "female", weightKg: 65, heightCm: 160, lifeStage: "pregnant" });
    expect(t.calories).toBeGreaterThan(t.tdee);
    expect(t.warnings).toEqual(expect.arrayContaining(["PREGNANCY_NO_DEFICIT", "MEDICAL_SUPERVISION"]));
  });

  it("does not prescribe a deficit to underweight users", () => {
    const t = computeTargets({ ...base, weightKg: 50, heightCm: 175 });
    expect(t.calories).toBeGreaterThanOrEqual(t.tdee - 10);
    expect(t.warnings).toContain("UNDERWEIGHT_NO_DEFICIT");
  });

  it("caps protein for kidney disease", () => {
    const t = computeTargets({ ...base, conditions: ["kidney_disease"] });
    expect(t.protein).toBeLessThanOrEqual(Math.round(0.8 * referenceWeightKg(97, 178)));
    expect(t.warnings).toContain("KIDNEY_PROTEIN_CAP");
  });

  it("caps carbohydrate share for diabetes", () => {
    const t = computeTargets({ ...base, conditions: ["diabetes"] });
    expect((t.carbs * 4) / t.calories).toBeLessThanOrEqual(0.46);
  });

  it("supports three-meal schedules", () => {
    const t = computeTargets({ ...base, mealsPerDay: 3 });
    expect(Object.keys(t.mealSplit)).toEqual(["breakfast", "lunch", "dinner"]);
    expect(Object.values(t.mealSplit).reduce((a, b) => a + (b ?? 0), 0)).toBeCloseTo(1, 5);
  });
});

describe("ageFromDob", () => {
  it("handles birthdays not yet reached this year", () => {
    expect(ageFromDob("1996-12-31", new Date("2026-12-07T00:00:00Z"))).toBe(29);
    expect(ageFromDob("1996-01-01", new Date("2026-12-07T00:00:00Z"))).toBe(30);
  });
});
