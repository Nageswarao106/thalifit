import { createRng } from "./random.js";
import type { Experience, Goal, Limitation, WorkoutSetting } from "./types.js";

export const PATTERNS = [
  "squat",
  "hinge",
  "lunge",
  "quad",
  "hamstring",
  "glute",
  "calves",
  "h_push",
  "incline_push",
  "v_push",
  "h_pull",
  "v_pull",
  "lateral",
  "rear_delt",
  "biceps",
  "triceps",
  "core",
  "cardio",
  "mobility",
  "yoga",
] as const;
export type Pattern = (typeof PATTERNS)[number];

export type ExerciseIcon = "press" | "pull" | "shoulder" | "arms" | "squat" | "deadlift" | "core" | "cardio" | "yoga";

export interface CatalogExercise {
  slug: string;
  name: string;
  nameHi?: string;
  pattern: Pattern;
  /** Where this exercise can be performed. */
  settings: WorkoutSetting[];
  level: Experience;
  avoidFor: Limitation[];
  icon: ExerciseIcon;
  cue: string;
  /** For timed movements (planks, walks). */
  timed?: string;
}

export type DayKind = "strength" | "cardio" | "recovery" | "rest";

export interface PlannedExercise {
  slug: string;
  name: string;
  nameHi?: string;
  icon: ExerciseIcon;
  sets: number;
  reps: string;
  load: string;
  note: string;
}

export interface PlannedWorkoutDay {
  dayIndex: number;
  kind: DayKind;
  focus: string;
  exercises: PlannedExercise[];
}

export interface WorkoutInput {
  setting: WorkoutSetting;
  experience: Experience;
  daysPerWeek: number;
  goal: Goal;
  limitations?: Limitation[];
  exercises: CatalogExercise[];
  seed: number;
}

const SCHEDULE: Record<number, number[]> = {
  1: [2],
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 3, 4],
  6: [0, 1, 2, 3, 4, 5],
  7: [0, 1, 2, 3, 4, 5, 6],
};

const SPLITS: Record<number, string[]> = {
  1: ["full_body_a"],
  2: ["full_body_a", "full_body_b"],
  3: ["full_body_a", "full_body_b", "full_body_c"],
  4: ["upper_a", "lower_a", "upper_b", "lower_b"],
  5: ["upper_a", "lower_a", "cardio_core", "upper_b", "lower_b"],
  6: ["push", "pull", "legs", "push", "pull", "legs"],
  7: ["push", "pull", "legs", "cardio_core", "push", "pull", "legs"],
};

const SPLIT_PATTERNS: Record<string, Pattern[]> = {
  full_body_a: ["squat", "h_push", "h_pull", "hinge", "core"],
  full_body_b: ["lunge", "v_push", "v_pull", "glute", "core"],
  full_body_c: ["squat", "incline_push", "h_pull", "hamstring", "core"],
  upper_a: ["incline_push", "v_pull", "v_push", "h_pull", "triceps"],
  upper_b: ["h_push", "h_pull", "lateral", "rear_delt", "biceps"],
  lower_a: ["squat", "hinge", "quad", "calves", "core"],
  lower_b: ["lunge", "hamstring", "glute", "quad", "core"],
  push: ["h_push", "v_push", "incline_push", "lateral", "triceps"],
  pull: ["v_pull", "h_pull", "rear_delt", "biceps", "core"],
  legs: ["squat", "hinge", "lunge", "calves", "core"],
  cardio_core: ["cardio", "core", "core", "mobility"],
  yoga_flow: ["yoga", "mobility", "core"],
  recovery: ["cardio", "mobility"],
};

const LEVEL_RANK: Record<Experience, number> = { beginner: 0, intermediate: 1, advanced: 2 };

function prescription(experience: Experience, goal: Goal): { sets: number; reps: string } {
  if (experience === "beginner") return { sets: 3, reps: goal === "lose" ? "12-15" : "10-12" };
  if (experience === "intermediate") return { sets: goal === "gain" ? 4 : 3, reps: goal === "gain" ? "8-12" : "10-12" };
  return { sets: 4, reps: goal === "gain" ? "6-10" : "8-12" };
}

/** Generates a weekly workout schedule suited to setting, experience, goal and limitations. */
export function generateWorkoutPlan(input: WorkoutInput): PlannedWorkoutDay[] {
  const rng = createRng(input.seed);
  const days = Math.max(1, Math.min(7, Math.round(input.daysPerWeek)));
  const trainingDays = SCHEDULE[days]!;
  const splits = input.setting === "yoga_walk" ? trainingDays.map(() => "yoga_flow") : SPLITS[days]!;
  const limits = input.limitations ?? [];
  const usable = input.exercises.filter(
    (e) =>
      e.settings.includes(input.setting === "yoga_walk" ? "home" : input.setting) &&
      LEVEL_RANK[e.level] <= LEVEL_RANK[input.experience] &&
      !e.avoidFor.some((l) => limits.includes(l)),
  );
  const rx = prescription(input.experience, input.goal);

  const pick = (pattern: Pattern, taken: Set<string>): CatalogExercise | undefined => {
    const options = usable.filter((e) => e.pattern === pattern && !taken.has(e.slug));
    if (!options.length) return undefined;
    return options[Math.floor(rng() * options.length)];
  };

  const toPlanned = (e: CatalogExercise, kind: DayKind): PlannedExercise => {
    if (e.timed || e.pattern === "cardio" || e.pattern === "mobility" || e.pattern === "yoga") {
      const minutes = e.pattern === "cardio" ? (kind === "strength" ? "12 min" : input.goal === "lose" ? "40 min" : "25 min") : undefined;
      return {
        slug: e.slug,
        name: e.name,
        nameHi: e.nameHi,
        icon: e.icon,
        sets: e.pattern === "core" ? 3 : 1,
        reps: minutes ?? e.timed ?? "15 min",
        load: e.pattern === "cardio" ? "Moderate pace" : "Bodyweight",
        note: e.cue,
      };
    }
    return {
      slug: e.slug,
      name: e.name,
      nameHi: e.nameHi,
      icon: e.icon,
      sets: rx.sets,
      reps: rx.reps,
      load: input.setting === "gym" ? "Weight that leaves ~2 reps in reserve" : "Bodyweight / light dumbbells",
      note: e.cue,
    };
  };

  const plan: PlannedWorkoutDay[] = [];
  for (let d = 0; d < 7; d++) {
    const idx = trainingDays.indexOf(d);
    let focus: string;
    let kind: DayKind;
    if (idx >= 0) {
      focus = splits[idx]!;
      kind = focus === "cardio_core" ? "cardio" : focus === "yoga_flow" ? "recovery" : "strength";
    } else if (d === 6) {
      focus = "rest";
      kind = "rest";
    } else {
      focus = "recovery";
      kind = "recovery";
    }
    const taken = new Set<string>();
    const exercises: PlannedExercise[] = [];
    for (const pattern of SPLIT_PATTERNS[focus] ?? []) {
      const e = pick(pattern, taken);
      if (e) {
        taken.add(e.slug);
        exercises.push(toPlanned(e, kind));
      }
    }
    if (kind === "strength" && (input.goal === "lose" || input.goal === "recomp")) {
      const finisher = pick("cardio", taken);
      if (finisher) exercises.push(toPlanned(finisher, kind));
    }
    if (kind === "rest") {
      const walk = usable.find((e) => e.pattern === "cardio" && e.slug.includes("walk"));
      if (walk) exercises.push({ ...toPlanned(walk, "recovery"), reps: "30 min", note: "Easy walk to keep daily steps up" });
    }
    plan.push({ dayIndex: d, kind, focus, exercises });
  }
  return plan;
}
