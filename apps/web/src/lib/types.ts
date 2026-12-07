import type { Basis, DietType, Macros, Slot } from "@thalifit/core";

export interface User {
  id: string;
  name: string;
  email: string | null;
  emailVerified: boolean;
  phone: string | null;
  phoneVerified: boolean;
  hasPassword: boolean;
  googleLinked: boolean;
  locale: "en" | "hi";
  onboarded: boolean;
  createdAt: string;
}

export interface Preferences {
  dietType: DietType;
  religious: string[];
  allergies: string[];
  excludeFoods: string[];
  zones: string[];
  cuisines: string[];
  mealsPerDay: 3 | 4;
  fastingDays: number[];
  conditions: string[];
  lifeStage: "none" | "pregnant" | "lactating";
  workoutSetting: "gym" | "home" | "yoga_walk";
  experience: "beginner" | "intermediate" | "advanced";
  workoutDays: number;
  limitations: string[];
  stepGoal: number;
}

export interface Profile {
  sex: "male" | "female" | "other";
  dateOfBirth: string;
  heightCm: number;
  weightKg: number;
  targetWeightKg: number | null;
  activity: string;
  goal: string;
  pace: string;
  timezone: string;
  preferences: Preferences;
  targetOverrides: { calories?: number; protein?: number; fiber?: number; waterMl?: number };
  healthConsent: boolean;
}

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
  bmiCategory: "underweight" | "normal" | "overweight" | "obese";
  expectedWeeklyChangeKg: number;
  warnings: string[];
  overridden: string[];
  age: number;
}

export interface Food extends Macros {
  id: string;
  slug: string;
  custom: boolean;
  name: string;
  nameHi?: string;
  aliases: string[];
  category: string;
  zones: string[];
  cuisines: string[];
  diet: "vegan" | "veg" | "egg" | "nonveg";
  jainOk: boolean;
  fastingOk: boolean;
  allergens: string[];
  tags: string[];
  basis: Basis;
  pieceName?: string;
  gramsPerPiece?: number;
  servings: { label: string; labelHi?: string; qty: number }[];
}

export interface PlanItem {
  id: string;
  dayIndex: number;
  slot: Slot;
  foodId: string | null;
  slug: string;
  name: string;
  nameHi: string | null;
  basis: Basis;
  pieceName: string | null;
  gramsPerPiece: number | null;
  step: number;
  qty: number;
  per: Macros;
  totals: Macros;
  booster: boolean;
  eatenEntryId?: string | null;
}

export interface PlanMeal {
  slot: Slot;
  templateSlug: string | null;
  templateName: string | null;
  templateNameHi: string | null;
  items: PlanItem[];
  totals: Macros;
}

export interface PlanDay {
  dayIndex: number;
  date: string;
  isFasting: boolean;
  meals: PlanMeal[];
  totals: Macros;
}

export interface MealPlan {
  id: string;
  weekStart: string;
  targets: { calories: number; protein: number; carbs: number; fat: number; fiber: number; waterMl: number };
  fastingDays: number[];
  warnings: { code: string }[];
  generatedAt: string;
  days: PlanDay[];
}

export interface DiaryEntry {
  id: string;
  date: string;
  slot: Slot;
  foodId: string | null;
  name: string;
  basis: Basis;
  pieceName: string | null;
  qty: number;
  per: Macros;
  totals: Macros;
  planItemId: string | null;
}

export interface Exercise {
  id: string;
  dayIndex: number;
  slug: string | null;
  name: string;
  nameHi: string | null;
  icon: string;
  sets: number;
  reps: string;
  load: string;
  note: string;
  done?: boolean;
}

export interface WorkoutDay {
  dayIndex: number;
  kind: "strength" | "cardio" | "recovery" | "rest";
  focus: string;
  exercises: Exercise[];
}

export interface WorkoutPlan {
  id: string;
  setting: string;
  experience: string;
  days: WorkoutDay[];
}

export interface Today {
  date: string;
  dayIndex: number;
  planId: string | null;
  isFasting: boolean;
  meals: PlanMeal[];
  diary: { entries: DiaryEntry[]; totals: Macros };
  workout: WorkoutDay | null;
}

export interface Checkin {
  date: string;
  waterMl: number | null;
  steps: number | null;
  sleepHours: number | null;
  mood: number | null;
  habits: Record<string, boolean>;
}

export interface BodyMetric {
  date: string;
  weightKg: number | null;
  waistCm: number | null;
  hipCm: number | null;
  chestCm: number | null;
  bodyFatPct: number | null;
}

export interface ProgressSummary {
  latest: { date: string; weightKg: number } | null;
  start: { date: string; weightKg: number } | null;
  totalChangeKg: number | null;
  change7dKg: number | null;
  change30dKg: number | null;
  targetWeightKg: number | null;
  bmi: number | null;
  trend: { date: string; weightKg: number }[];
  streakDays: number;
}
