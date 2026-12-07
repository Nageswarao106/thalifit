"use client";

import { ACTIVITY_LEVELS, ALLERGENS, CONDITIONS, DIET_TYPES, GOALS, LIMITATIONS, PACES, RELIGIOUS_PREFS, ZONES } from "@thalifit/core";
import { useState, type ReactNode } from "react";
import { Checkbox, Chips, Field, Input, Select } from "./ui";
import { useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Preferences, Profile } from "@/lib/types";

export interface ProfileDraft {
  name: string;
  sex: Profile["sex"] | "";
  dateOfBirth: string;
  heightCm: string;
  weightKg: string;
  targetWeightKg: string;
  activity: string;
  goal: string;
  pace: string;
  preferences: Preferences;
  healthConsent: boolean;
  targetOverrides: { calories: string; protein: string; fiber: string; waterMl: string };
}

export const emptyDraft = (name = ""): ProfileDraft => ({
  name,
  sex: "",
  dateOfBirth: "",
  heightCm: "",
  weightKg: "",
  targetWeightKg: "",
  activity: "light",
  goal: "lose",
  pace: "moderate",
  healthConsent: false,
  targetOverrides: { calories: "", protein: "", fiber: "", waterMl: "" },
  preferences: {
    dietType: "vegetarian",
    religious: [],
    allergies: [],
    excludeFoods: [],
    zones: [],
    cuisines: [],
    mealsPerDay: 4,
    fastingDays: [],
    conditions: [],
    lifeStage: "none",
    workoutSetting: "home",
    experience: "beginner",
    workoutDays: 3,
    limitations: [],
    stepGoal: 8000,
  },
});

export function draftFromProfile(p: Profile, name: string): ProfileDraft {
  const o = p.targetOverrides ?? {};
  return {
    name,
    sex: p.sex,
    dateOfBirth: p.dateOfBirth,
    heightCm: String(p.heightCm),
    weightKg: String(p.weightKg),
    targetWeightKg: p.targetWeightKg ? String(p.targetWeightKg) : "",
    activity: p.activity,
    goal: p.goal,
    pace: p.pace,
    healthConsent: p.healthConsent,
    preferences: { ...emptyDraft().preferences, ...p.preferences },
    targetOverrides: {
      calories: o.calories ? String(o.calories) : "",
      protein: o.protein ? String(o.protein) : "",
      fiber: o.fiber ? String(o.fiber) : "",
      waterMl: o.waterMl ? String(o.waterMl) : "",
    },
  };
}

const num = (s: string) => (s.trim() === "" ? undefined : Number(s));

export function draftToPayload(d: ProfileDraft, locale: "en" | "hi") {
  const ov = d.targetOverrides;
  return {
    name: d.name || undefined,
    locale,
    sex: d.sex,
    dateOfBirth: d.dateOfBirth,
    heightCm: Number(d.heightCm),
    weightKg: Number(d.weightKg),
    targetWeightKg: num(d.targetWeightKg) ?? null,
    activity: d.activity,
    goal: d.goal,
    pace: d.pace,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
    preferences: { ...d.preferences, zones: d.preferences.zones.length ? d.preferences.zones : ["pan_indian"] },
    healthConsent: d.healthConsent,
    targetOverrides: Object.fromEntries(
      Object.entries({ calories: num(ov.calories), protein: num(ov.protein), fiber: num(ov.fiber), waterMl: num(ov.waterMl) }).filter(([, v]) => v !== undefined),
    ),
  };
}

export type Section = "about" | "goal" | "food" | "workout" | "health";

export function sectionValid(d: ProfileDraft, s: Section): boolean {
  if (s === "about") {
    const h = Number(d.heightCm);
    const w = Number(d.weightKg);
    return !!d.sex && /^\d{4}-\d{2}-\d{2}$/.test(d.dateOfBirth) && h >= 120 && h <= 230 && w >= 30 && w <= 300;
  }
  if (s === "health") {
    const sensitive = d.preferences.conditions.length > 0 || d.preferences.lifeStage !== "none";
    return !sensitive || d.healthConsent;
  }
  return true;
}

function Group({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-1 text-sm font-semibold text-slate-700">{title}</legend>
      {children}
    </fieldset>
  );
}

export function ProfileSection({ section, draft, onChange, errors = {} }: { section: Section; draft: ProfileDraft; onChange: (d: ProfileDraft) => void; errors?: Record<string, string> }) {
  const { t, days } = useI18n();
  const set = <K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) => onChange({ ...draft, [k]: v });
  const setP = <K extends keyof Preferences>(k: K, v: Preferences[K]) => onChange({ ...draft, preferences: { ...draft.preferences, [k]: v } });
  const p = draft.preferences;
  const L = (prefix: string, v: string) => t(`${prefix}.${v}` as DictKey);
  const [ft, setFt] = useState(() => (draft.heightCm ? String(Math.floor(Number(draft.heightCm) / 30.48)) : ""));
  const [inch, setInch] = useState(() => (draft.heightCm ? String(Math.round((Number(draft.heightCm) / 2.54) % 12)) : ""));
  const syncFeet = (f: string, i: string) => {
    setFt(f);
    setInch(i);
    const cm = (Number(f) || 0) * 30.48 + (Number(i) || 0) * 2.54;
    if (cm > 0) set("heightCm", String(Math.round(cm)));
  };
  const maxDob = new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().slice(0, 10);

  switch (section) {
    case "about":
      return (
        <div className="space-y-5">
          <Field label={t("auth.name")} htmlFor="pf-name" error={errors.name}>
            <Input id="pf-name" value={draft.name} maxLength={80} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Group title={t("f.sex")}>
            <Chips options={(["male", "female", "other"] as const).map((v) => ({ value: v, label: L("f.sex", v) }))} value={draft.sex as string} onChange={(v) => set("sex", v as Profile["sex"])} />
          </Group>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("f.dob")} htmlFor="pf-dob" error={errors.dateOfBirth}>
              <Input id="pf-dob" type="date" max={maxDob} min="1920-01-01" value={draft.dateOfBirth} onChange={(e) => set("dateOfBirth", e.target.value)} />
            </Field>
            <Field label={t("f.weight")} htmlFor="pf-w" error={errors.weightKg}>
              <Input id="pf-w" inputMode="decimal" value={draft.weightKg} onChange={(e) => set("weightKg", e.target.value.replace(/[^\d.]/g, ""))} placeholder="72.5" />
            </Field>
            <Field label={t("f.height")} htmlFor="pf-h" error={errors.heightCm}>
              <Input
                id="pf-h"
                inputMode="numeric"
                value={draft.heightCm}
                onChange={(e) => {
                  const v = e.target.value.replace(/\D/g, "");
                  set("heightCm", v);
                  if (v) {
                    setFt(String(Math.floor(Number(v) / 30.48)));
                    setInch(String(Math.round((Number(v) / 2.54) % 12)));
                  }
                }}
                placeholder="170"
              />
            </Field>
            <Field label={t("f.heightFt")}>
              <div className="flex gap-2">
                <Input aria-label="feet" inputMode="numeric" value={ft} onChange={(e) => syncFeet(e.target.value.replace(/\D/g, ""), inch)} placeholder="5" />
                <Input aria-label="inches" inputMode="numeric" value={inch} onChange={(e) => syncFeet(ft, e.target.value.replace(/\D/g, ""))} placeholder="7" />
              </div>
            </Field>
          </div>
        </div>
      );
    case "goal":
      return (
        <div className="space-y-5">
          <Group title={t("f.goal")}>
            <Chips options={GOALS.map((v) => ({ value: v, label: L("f.goal", v) }))} value={draft.goal} onChange={(v) => set("goal", v as string)} />
          </Group>
          {(draft.goal === "lose" || draft.goal === "gain") && (
            <Group title={t("f.pace")}>
              <Chips options={PACES.map((v) => ({ value: v, label: L("f.pace", v) }))} value={draft.pace} onChange={(v) => set("pace", v as string)} />
            </Group>
          )}
          <Field label={`${t("f.targetWeight")} (${t("common.optional")})`} htmlFor="pf-tw">
            <Input id="pf-tw" inputMode="decimal" value={draft.targetWeightKg} onChange={(e) => set("targetWeightKg", e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
          <Field label={t("f.activity")} htmlFor="pf-act">
            <Select id="pf-act" value={draft.activity} onChange={(e) => set("activity", e.target.value)}>
              {ACTIVITY_LEVELS.map((v) => (
                <option key={v} value={v}>
                  {L("f.activity", v)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      );
    case "food":
      return (
        <div className="space-y-5">
          <Group title={t("f.diet")}>
            <Chips options={DIET_TYPES.map((v) => ({ value: v, label: L("f.diet", v) }))} value={p.dietType} onChange={(v) => setP("dietType", v as Preferences["dietType"])} />
          </Group>
          <Group title={t("f.zones")}>
            <Chips multiple max={4} options={ZONES.map((v) => ({ value: v, label: L("zone", v) }))} value={p.zones} onChange={(v) => setP("zones", v as string[])} />
          </Group>
          <Group title={t("f.meals")}>
            <Chips options={[3, 4].map((v) => ({ value: v, label: L("f.meals", String(v)) }))} value={p.mealsPerDay} onChange={(v) => setP("mealsPerDay", v as 3 | 4)} />
          </Group>
          <Group title={t("f.religious")}>
            <Chips multiple options={RELIGIOUS_PREFS.map((v) => ({ value: v, label: L("rel", v) }))} value={p.religious} onChange={(v) => setP("religious", v as string[])} />
          </Group>
          <Group title={t("f.allergies")}>
            <Chips multiple options={ALLERGENS.map((v) => ({ value: v, label: L("al", v) }))} value={p.allergies} onChange={(v) => setP("allergies", v as string[])} />
          </Group>
          <Group title={t("f.fasting")}>
            <Chips multiple options={days.map((d, i) => ({ value: i, label: d }))} value={p.fastingDays} onChange={(v) => setP("fastingDays", v as number[])} />
            <p className="text-xs text-slate-500">{t("f.fastingHint")}</p>
          </Group>
        </div>
      );
    case "workout":
      return (
        <div className="space-y-5">
          <Group title={t("f.workoutSetting")}>
            <Chips options={(["gym", "home", "yoga_walk"] as const).map((v) => ({ value: v, label: L("ws", v) }))} value={p.workoutSetting} onChange={(v) => setP("workoutSetting", v as Preferences["workoutSetting"])} />
          </Group>
          <Group title={t("f.experience")}>
            <Chips options={(["beginner", "intermediate", "advanced"] as const).map((v) => ({ value: v, label: L("exp", v) }))} value={p.experience} onChange={(v) => setP("experience", v as Preferences["experience"])} />
          </Group>
          <Group title={t("f.workoutDays")}>
            <Chips options={[0, 1, 2, 3, 4, 5, 6].map((v) => ({ value: v, label: String(v) }))} value={p.workoutDays} onChange={(v) => setP("workoutDays", v as number)} />
          </Group>
          <Group title={t("f.limitations")}>
            <Chips multiple options={LIMITATIONS.map((v) => ({ value: v, label: L("lim", v) }))} value={p.limitations} onChange={(v) => setP("limitations", v as string[])} />
          </Group>
          <Field label={t("f.stepGoal")} htmlFor="pf-steps">
            <Select id="pf-steps" value={p.stepGoal} onChange={(e) => setP("stepGoal", Number(e.target.value))}>
              {[5000, 6000, 7000, 8000, 10000, 12000, 15000].map((v) => (
                <option key={v} value={v}>
                  {v.toLocaleString("en-IN")}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      );
    case "health": {
      const sensitive = p.conditions.length > 0 || p.lifeStage !== "none";
      return (
        <div className="space-y-5">
          <Group title={t("f.conditions")}>
            <Chips multiple options={CONDITIONS.map((v) => ({ value: v, label: L("cond", v) }))} value={p.conditions} onChange={(v) => setP("conditions", v as string[])} />
          </Group>
          {draft.sex !== "male" && (
            <Group title={t("f.lifeStage")}>
              <Chips options={(["none", "pregnant", "lactating"] as const).map((v) => ({ value: v, label: L("ls", v) }))} value={p.lifeStage} onChange={(v) => setP("lifeStage", v as Preferences["lifeStage"])} />
            </Group>
          )}
          {sensitive && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <Checkbox checked={draft.healthConsent} onChange={(v) => set("healthConsent", v)}>
                {t("f.healthConsent")}
              </Checkbox>
            </div>
          )}
          <p className="text-xs leading-relaxed text-slate-500">{t("common.disclaimer")}</p>
        </div>
      );
    }
  }
}
