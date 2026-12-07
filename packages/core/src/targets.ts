import type { ActivityLevel, Condition, Goal, LifeStage, Pace, Sex, Slot } from "./types.js";

export interface TargetInput {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: Goal;
  pace: Pace;
  workoutDaysPerWeek: number;
  conditions?: Condition[];
  lifeStage?: LifeStage;
  mealsPerDay?: 3 | 4;
}

export type WarningCode =
  | "MEDICAL_SUPERVISION"
  | "KIDNEY_PROTEIN_CAP"
  | "PREGNANCY_NO_DEFICIT"
  | "LACTATION_NO_AGGRESSIVE_DEFICIT"
  | "DIABETES_CARB_CAP"
  | "HYPERTENSION_SODIUM"
  | "CALORIE_FLOOR_APPLIED"
  | "DEFICIT_CAPPED"
  | "SENIOR_PROTEIN_MIN"
  | "UNDERWEIGHT_NO_DEFICIT";

export interface Targets {
  bmr: number;
  tdee: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  waterMl: number;
  bmi: number;
  /** Asian-Indian BMI cut-offs (Misra et al., Indian consensus guidelines). */
  bmiCategory: "underweight" | "normal" | "overweight" | "obese";
  /** Expected weekly weight change in kg (negative = loss). */
  expectedWeeklyChangeKg: number;
  mealSplit: Partial<Record<Slot, number>>;
  warnings: WarningCode[];
  method: "mifflin_st_jeor";
}

export const ACTIVITY_MULTIPLIER: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

/** Approximate energy in 1 kg of body-weight change. */
const KCAL_PER_KG = 7700;
const LOSS_RATE_KG_PER_WEEK: Record<Pace, number> = { slow: 0.25, moderate: 0.5, fast: 0.75 };
const GAIN_SURPLUS: Record<Pace, number> = { slow: 200, moderate: 350, fast: 500 };

export function bmrMifflin(sex: Sex, weightKg: number, heightCm: number, age: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  if (sex === "male") return base + 5;
  if (sex === "female") return base - 161;
  return base - 78; // midpoint for users who do not identify as male/female
}

export function bmi(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  return weightKg / (m * m);
}

export function bmiCategoryAsian(value: number): Targets["bmiCategory"] {
  if (value < 18.5) return "underweight";
  if (value < 23) return "normal";
  if (value < 25) return "overweight";
  return "obese";
}

/**
 * Protein is computed on an adjusted body weight for higher BMIs so that
 * recommendations stay realistic (and affordable) for vegetarian Indian diets.
 */
export function referenceWeightKg(weightKg: number, heightCm: number): number {
  const m = heightCm / 100;
  const idealAt22_5 = 22.5 * m * m;
  if (weightKg <= idealAt22_5 * 1.1) return weightKg;
  return idealAt22_5 + 0.4 * (weightKg - idealAt22_5);
}

export function ageFromDob(dob: string, today: Date = new Date()): number {
  const d = new Date(`${dob}T00:00:00Z`);
  let age = today.getUTCFullYear() - d.getUTCFullYear();
  const m = today.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < d.getUTCDate())) age--;
  return age;
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const round5 = (n: number) => Math.round(n / 5) * 5;

export function computeTargets(input: TargetInput): Targets {
  if (input.age < 18) throw new RangeError("Targets are only computed for adults (18+)");
  const conditions = input.conditions ?? [];
  const lifeStage = input.lifeStage ?? "none";
  const warnings = new Set<WarningCode>();

  const bmr = bmrMifflin(input.sex, input.weightKg, input.heightCm, input.age);
  const tdee = bmr * ACTIVITY_MULTIPLIER[input.activity];
  const bmiValue = bmi(input.weightKg, input.heightCm);
  const bmiCat = bmiCategoryAsian(bmiValue);

  let goal: Goal = input.goal;
  if (lifeStage === "pregnant" && (goal === "lose" || goal === "recomp")) {
    goal = "maintain";
    warnings.add("PREGNANCY_NO_DEFICIT");
  }
  if (bmiCat === "underweight" && (goal === "lose" || goal === "recomp")) {
    goal = "maintain";
    warnings.add("UNDERWEIGHT_NO_DEFICIT");
  }

  let calories = tdee;
  if (goal === "lose") {
    const pace = lifeStage === "lactating" && input.pace === "fast" ? "moderate" : input.pace;
    if (pace !== input.pace) warnings.add("LACTATION_NO_AGGRESSIVE_DEFICIT");
    let deficit = (LOSS_RATE_KG_PER_WEEK[pace] * KCAL_PER_KG) / 7;
    const maxDeficit = tdee * (lifeStage === "lactating" ? 0.15 : 0.25);
    if (deficit > maxDeficit) {
      deficit = maxDeficit;
      warnings.add("DEFICIT_CAPPED");
    }
    calories = tdee - deficit;
  } else if (goal === "recomp") {
    calories = tdee * 0.9;
  } else if (goal === "gain") {
    calories = tdee + GAIN_SURPLUS[input.pace];
  }
  if (lifeStage === "pregnant") calories += 340; // ICMR-NIN 2020 additional requirement (2nd trimester)
  if (lifeStage === "lactating") calories += 600; // ICMR-NIN 2020 (0–6 months)

  const floor = input.sex === "male" ? 1500 : 1200;
  if (calories < floor) {
    calories = floor;
    warnings.add("CALORIE_FLOOR_APPLIED");
  }
  calories = Math.round(calories / 10) * 10;

  // Protein (g/kg of reference weight)
  const refW = referenceWeightKg(input.weightKg, input.heightCm);
  const trains = input.workoutDaysPerWeek >= 2;
  let perKg = { lose: 1.8, recomp: 2.0, maintain: 1.4, gain: 1.7 }[goal];
  if (!trains) perKg = Math.min(perKg, 1.2);
  if (input.age >= 60) {
    perKg = Math.max(perKg, 1.2);
    warnings.add("SENIOR_PROTEIN_MIN");
  }
  let protein = refW * perKg;
  if (lifeStage === "pregnant") protein += 9.5;
  if (lifeStage === "lactating") protein += 17;
  if (conditions.includes("kidney_disease")) {
    protein = Math.min(protein, 0.8 * refW);
    warnings.add("KIDNEY_PROTEIN_CAP");
  }
  protein = Math.round(protein);

  // Fat: 25% of energy but at least 0.6 g/kg reference weight.
  let fat = Math.max((calories * 0.25) / 9, 0.6 * refW);
  // Carbs: remainder, capped at 45% energy for diabetes/prediabetes/PCOS.
  let carbs = (calories - protein * 4 - fat * 9) / 4;
  if (conditions.some((c) => c === "diabetes" || c === "prediabetes" || c === "pcos")) {
    const cap = (calories * 0.45) / 4;
    if (carbs > cap) {
      fat += ((carbs - cap) * 4) / 9;
      carbs = cap;
    }
    warnings.add("DIABETES_CARB_CAP");
  }
  carbs = Math.max(0, carbs);

  // Fibre: ~15 g per 1000 kcal (ICMR-NIN: 30 g / 2000 kcal), bounded.
  const fiber = clamp(Math.round((calories / 1000) * 15), 25, 45);

  // Water: 35 ml/kg, +500 ml on training schedules, bounded.
  const waterMl = round5(clamp(input.weightKg * 35 + (trains ? 500 : 0), 2000, 4500) / 10) * 10;

  if (conditions.includes("hypertension")) warnings.add("HYPERTENSION_SODIUM");
  if (conditions.length > 0 || lifeStage !== "none") warnings.add("MEDICAL_SUPERVISION");

  const expectedWeeklyChangeKg = Math.round((((calories - tdee) * 7) / KCAL_PER_KG) * 100) / 100;

  const mealSplit: Targets["mealSplit"] =
    (input.mealsPerDay ?? 4) === 3
      ? { breakfast: 0.3, lunch: 0.4, dinner: 0.3 }
      : { breakfast: 0.25, lunch: 0.35, snack: 0.1, dinner: 0.3 };

  return {
    bmr: Math.round(bmr),
    tdee: Math.round(tdee),
    calories,
    protein,
    carbs: Math.round(carbs),
    fat: Math.round(fat),
    fiber,
    waterMl,
    bmi: Math.round(bmiValue * 10) / 10,
    bmiCategory: bmiCat,
    expectedWeeklyChangeKg,
    mealSplit,
    warnings: [...warnings],
    method: "mifflin_st_jeor",
  };
}
