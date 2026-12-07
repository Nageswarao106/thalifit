import { ageFromDob, computeTargets, todayIn, type Targets } from "@thalifit/core";
import type { ProfileRow } from "./repo.js";
import type { ProfileInput } from "./schemas.js";

type Prefs = ProfileInput["preferences"];

/** Compute targets from a stored profile, then apply any manual overrides from the user. */
export function targetsForProfile(p: ProfileRow): Targets & { overridden: string[]; age: number } {
  const prefs = p.preferences as Prefs;
  const today = new Date(`${todayIn(p.timezone)}T12:00:00Z`);
  const age = ageFromDob(p.date_of_birth, today);
  const t = computeTargets({
    sex: p.sex as ProfileInput["sex"],
    age,
    heightCm: Number(p.height_cm),
    weightKg: Number(p.weight_kg),
    activity: p.activity as ProfileInput["activity"],
    goal: p.goal as ProfileInput["goal"],
    pace: p.pace as ProfileInput["pace"],
    workoutDaysPerWeek: prefs.workoutDays ?? 3,
    conditions: prefs.conditions ?? [],
    lifeStage: prefs.lifeStage ?? "none",
    mealsPerDay: prefs.mealsPerDay ?? 4,
  });
  const o = p.target_overrides ?? {};
  const overridden: string[] = [];
  if (o.calories) {
    t.calories = o.calories;
    overridden.push("calories");
  }
  if (o.protein) {
    t.protein = o.protein;
    overridden.push("protein");
  }
  if (o.calories || o.protein) {
    t.fat = Math.round((t.calories * 0.25) / 9);
    t.carbs = Math.max(0, Math.round((t.calories - t.protein * 4 - t.fat * 9) / 4));
  }
  if (o.fiber) {
    t.fiber = o.fiber;
    overridden.push("fiber");
  }
  if (o.waterMl) {
    t.waterMl = o.waterMl;
    overridden.push("waterMl");
  }
  return { ...t, overridden, age };
}

export function profileDto(p: ProfileRow) {
  return {
    sex: p.sex,
    dateOfBirth: p.date_of_birth,
    heightCm: Number(p.height_cm),
    weightKg: Number(p.weight_kg),
    targetWeightKg: p.target_weight_kg === null ? null : Number(p.target_weight_kg),
    activity: p.activity,
    goal: p.goal,
    pace: p.pace,
    timezone: p.timezone,
    preferences: p.preferences,
    targetOverrides: p.target_overrides,
    healthConsent: p.health_consent_at !== null,
    onboardedAt: p.onboarded_at,
    updatedAt: p.updated_at,
  };
}
