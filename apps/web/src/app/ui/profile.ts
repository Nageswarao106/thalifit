import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, model } from "@angular/core";
import { ACTIVITY_LEVELS, ALLERGENS, CONDITIONS, DIET_TYPES, GOALS, LIMITATIONS, PACES, RELIGIOUS_PREFS, ZONES } from "@thalifit/core";
import { I18n } from "../core/i18n";
import type { Preferences, Profile } from "../core/types";
import { type ChipOption, Chips } from "./basics";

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
export const SECTIONS: { key: Section; title: string }[] = [
  { key: "about", title: "onb.about" },
  { key: "goal", title: "onb.goal" },
  { key: "food", title: "onb.food" },
  { key: "workout", title: "onb.workout" },
  { key: "health", title: "onb.health" },
];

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

const feetOf = (cm: string) => (cm ? String(Math.floor(Number(cm) / 30.48)) : "");
const inchOf = (cm: string) => (cm ? String(Math.round((Number(cm) / 2.54) % 12)) : "");

/** One section of the profile form (shared by onboarding and settings). */
@Component({
  selector: "tf-profile-section",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Chips],
  template: `@let d = draft();
    @let p = d.preferences;
    @switch (section()) {
      @case ("about") {
        <div class="space-y-5">
          <div>
            <label class="label" for="pf-name">{{ i18n.t("auth.name") }}</label>
            <input id="pf-name" class="input" maxlength="80" [value]="d.name" (input)="set('name', val($event))" />
            @if (errors()["name"]; as e) {
              <p class="field-error">{{ e }}</p>
            }
          </div>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.sex") }}</legend>
            <tf-chips [options]="opts('f.sex', ['male', 'female', 'other'])" [value]="d.sex" (valueChange)="set('sex', $any($event))" />
          </fieldset>
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label class="label" for="pf-dob">{{ i18n.t("f.dob") }}</label>
              <input id="pf-dob" class="input" type="date" [max]="maxDob" min="1920-01-01" [value]="d.dateOfBirth" (input)="set('dateOfBirth', val($event))" />
              @if (errors()["dateOfBirth"]; as e) {
                <p class="field-error">{{ e }}</p>
              }
            </div>
            <div>
              <label class="label" for="pf-w">{{ i18n.t("f.weight") }}</label>
              <input id="pf-w" class="input" inputmode="decimal" placeholder="72.5" [value]="d.weightKg" (input)="set('weightKg', decimal(val($event)))" />
              @if (errors()["weightKg"]; as e) {
                <p class="field-error">{{ e }}</p>
              }
            </div>
            <div>
              <label class="label" for="pf-h">{{ i18n.t("f.height") }}</label>
              <input id="pf-h" class="input" inputmode="numeric" placeholder="170" [value]="d.heightCm" (input)="setCm(val($event))" />
              @if (errors()["heightCm"]; as e) {
                <p class="field-error">{{ e }}</p>
              }
            </div>
            <div>
              <span class="label">{{ i18n.t("f.heightFt") }}</span>
              <div class="flex gap-2">
                <input aria-label="feet" class="input" inputmode="numeric" placeholder="5" [value]="ft()" (input)="setFeet(digits(val($event)), inch())" />
                <input aria-label="inches" class="input" inputmode="numeric" placeholder="7" [value]="inch()" (input)="setFeet(ft(), digits(val($event)))" />
              </div>
            </div>
          </div>
        </div>
      }
      @case ("goal") {
        <div class="space-y-5">
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.goal") }}</legend>
            <tf-chips [options]="opts('f.goal', goals)" [value]="d.goal" (valueChange)="set('goal', $any($event))" />
          </fieldset>
          @if (d.goal === "lose" || d.goal === "gain") {
            <fieldset class="space-y-2.5">
              <legend class="label">{{ i18n.t("f.pace") }}</legend>
              <tf-chips [options]="opts('f.pace', paces)" [value]="d.pace" (valueChange)="set('pace', $any($event))" />
            </fieldset>
          }
          <div>
            <label class="label" for="pf-tw">{{ i18n.t("f.targetWeight") }} ({{ i18n.t("common.optional") }})</label>
            <input id="pf-tw" class="input" inputmode="decimal" [value]="d.targetWeightKg" (input)="set('targetWeightKg', decimal(val($event)))" />
          </div>
          <div>
            <label class="label" for="pf-act">{{ i18n.t("f.activity") }}</label>
            <select id="pf-act" class="input" (change)="set('activity', val($event))">
              @for (v of activities; track v) {
                <option [value]="v" [selected]="v === d.activity">{{ i18n.t("f.activity." + v) }}</option>
              }
            </select>
          </div>
        </div>
      }
      @case ("food") {
        <div class="space-y-5">
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.diet") }}</legend>
            <tf-chips [options]="opts('f.diet', diets)" [value]="p.dietType" (valueChange)="setP('dietType', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.zones") }}</legend>
            <tf-chips [multiple]="true" [max]="4" [options]="opts('zone', zones)" [value]="p.zones" (valueChange)="setP('zones', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.meals") }}</legend>
            <tf-chips [options]="mealOpts()" [value]="p.mealsPerDay" (valueChange)="setP('mealsPerDay', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.religious") }}</legend>
            <tf-chips [multiple]="true" [options]="opts('rel', religious)" [value]="p.religious" (valueChange)="setP('religious', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.allergies") }}</legend>
            <tf-chips [multiple]="true" [options]="opts('al', allergens)" [value]="p.allergies" (valueChange)="setP('allergies', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.fasting") }}</legend>
            <tf-chips [multiple]="true" [options]="dayOpts()" [value]="p.fastingDays" (valueChange)="setP('fastingDays', $any($event))" />
            <p class="hint">{{ i18n.t("f.fastingHint") }}</p>
          </fieldset>
        </div>
      }
      @case ("workout") {
        <div class="space-y-5">
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.workoutSetting") }}</legend>
            <tf-chips [options]="opts('ws', ['gym', 'home', 'yoga_walk'])" [value]="p.workoutSetting" (valueChange)="setP('workoutSetting', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.experience") }}</legend>
            <tf-chips [options]="opts('exp', ['beginner', 'intermediate', 'advanced'])" [value]="p.experience" (valueChange)="setP('experience', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.workoutDays") }}</legend>
            <tf-chips [options]="workoutDayOpts" [value]="p.workoutDays" (valueChange)="setP('workoutDays', $any($event))" />
          </fieldset>
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.limitations") }}</legend>
            <tf-chips [multiple]="true" [options]="opts('lim', limitations)" [value]="p.limitations" (valueChange)="setP('limitations', $any($event))" />
          </fieldset>
          <div>
            <label class="label" for="pf-steps">{{ i18n.t("f.stepGoal") }}</label>
            <select id="pf-steps" class="input" (change)="setP('stepGoal', +val($event))">
              @for (v of stepGoals; track v) {
                <option [value]="v" [selected]="v === p.stepGoal">{{ v.toLocaleString("en-IN") }}</option>
              }
            </select>
          </div>
        </div>
      }
      @case ("health") {
        <div class="space-y-5">
          <fieldset class="space-y-2.5">
            <legend class="label">{{ i18n.t("f.conditions") }}</legend>
            <tf-chips [multiple]="true" [options]="opts('cond', conditions)" [value]="p.conditions" (valueChange)="setP('conditions', $any($event))" />
          </fieldset>
          @if (d.sex !== "male") {
            <fieldset class="space-y-2.5">
              <legend class="label">{{ i18n.t("f.lifeStage") }}</legend>
              <tf-chips [options]="opts('ls', ['none', 'pregnant', 'lactating'])" [value]="p.lifeStage" (valueChange)="setP('lifeStage', $any($event))" />
            </fieldset>
          }
          @if (sensitive()) {
            <div class="alert alert-warn">
              <label class="flex cursor-pointer items-start gap-3 text-sm">
                <input type="checkbox" class="check" [checked]="d.healthConsent" (change)="set('healthConsent', $any($event.target).checked)" />
                <span>{{ i18n.t("f.healthConsent") }}</span>
              </label>
            </div>
          }
          <p class="text-xs leading-relaxed text-slate-400">{{ i18n.t("common.disclaimer") }}</p>
        </div>
      }
    }`,
})
export class ProfileSection {
  readonly section = input.required<Section>();
  readonly draft = model.required<ProfileDraft>();
  readonly errors = input<Record<string, string>>({});
  protected readonly i18n = inject(I18n);

  protected readonly goals = [...GOALS];
  protected readonly paces = [...PACES];
  protected readonly activities = ACTIVITY_LEVELS;
  protected readonly diets = [...DIET_TYPES];
  protected readonly zones = [...ZONES];
  protected readonly religious = [...RELIGIOUS_PREFS];
  protected readonly allergens = [...ALLERGENS];
  protected readonly conditions = [...CONDITIONS];
  protected readonly limitations = [...LIMITATIONS];
  protected readonly stepGoals = [5000, 6000, 7000, 8000, 10000, 12000, 15000];
  protected readonly workoutDayOpts: ChipOption<number>[] = [0, 1, 2, 3, 4, 5, 6].map((v) => ({ value: v, label: String(v) }));
  protected readonly maxDob = new Date(Date.now() - 18 * 365.25 * 86400000).toISOString().slice(0, 10);

  protected readonly ft = linkedSignal(() => feetOf(this.draft().heightCm));
  protected readonly inch = linkedSignal(() => inchOf(this.draft().heightCm));
  protected readonly sensitive = computed(() => this.draft().preferences.conditions.length > 0 || this.draft().preferences.lifeStage !== "none");
  protected readonly mealOpts = computed<ChipOption<number>[]>(() => [3, 4].map((v) => ({ value: v, label: this.i18n.t(`f.meals.${v}`) })));
  protected readonly dayOpts = computed<ChipOption<number>[]>(() => this.i18n.days().map((d, i) => ({ value: i, label: d })));

  protected val = (e: Event) => (e.target as HTMLInputElement).value;
  protected digits = (s: string) => s.replace(/\D/g, "");
  protected decimal = (s: string) => s.replace(/[^\d.]/g, "");

  protected opts(prefix: string, values: readonly string[]): ChipOption<string>[] {
    return values.map((v) => ({ value: v, label: this.i18n.t(`${prefix}.${v}`) }));
  }

  protected set<K extends keyof ProfileDraft>(k: K, v: ProfileDraft[K]) {
    this.draft.update((d) => ({ ...d, [k]: v }));
  }

  protected setP<K extends keyof Preferences>(k: K, v: Preferences[K]) {
    this.draft.update((d) => ({ ...d, preferences: { ...d.preferences, [k]: v } }));
  }

  protected setCm(raw: string) {
    this.set("heightCm", this.digits(raw));
  }

  protected setFeet(f: string, i: string) {
    this.ft.set(f);
    this.inch.set(i);
    const cm = (Number(f) || 0) * 30.48 + (Number(i) || 0) * 2.54;
    if (cm > 0) this.draft.update((d) => ({ ...d, heightCm: String(Math.round(cm)) }));
  }
}
