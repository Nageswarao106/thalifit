import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { EXERCISES } from "@thalifit/catalog";
import { dayIndexOf, daysBetween, generateWorkoutPlan, hashSeed, type PlannedWorkoutDay } from "@thalifit/core";
import { currentUser, isoDate, notFound, safeText, uuid, withTransaction, type DbPool } from "@thalifit/shared";
import type { PlannerContext } from "./app.js";
import { tokenOf } from "./routes-meals.js";

const ICONS = ["press", "pull", "shoulder", "arms", "squat", "deadlift", "core", "cardio", "yoga"] as const;

interface ExerciseRow {
  id: string;
  day_index: number;
  position: number;
  slug: string | null;
  name: string;
  name_hi: string | null;
  icon: string;
  sets: number;
  reps: string;
  load: string;
  note: string;
}

const exDto = (r: ExerciseRow) => ({
  id: r.id,
  dayIndex: r.day_index,
  position: r.position,
  slug: r.slug,
  name: r.name,
  nameHi: r.name_hi,
  icon: r.icon,
  sets: r.sets,
  reps: r.reps,
  load: r.load,
  note: r.note,
});

async function loadWorkoutPlan(pool: DbPool, userId: string) {
  const { rows } = await pool.query<{ id: string; setting: string; experience: string; days: { dayIndex: number; kind: string; focus: string }[]; generated_at: Date }>(
    "SELECT * FROM planner.workout_plans WHERE user_id = $1",
    [userId],
  );
  const plan = rows[0];
  if (!plan) return null;
  const { rows: ex } = await pool.query<ExerciseRow>("SELECT * FROM planner.workout_exercises WHERE plan_id = $1 ORDER BY day_index, position", [plan.id]);
  return {
    id: plan.id,
    setting: plan.setting,
    experience: plan.experience,
    generatedAt: plan.generated_at,
    days: plan.days.map((d) => ({ ...d, exercises: ex.filter((e) => e.day_index === d.dayIndex).map(exDto) })),
  };
}

/** The workout for a calendar date, with completion state. */
export async function loadWorkoutDay(pool: DbPool, userId: string, date: string) {
  const plan = await loadWorkoutPlan(pool, userId);
  if (!plan) return null;
  const day = plan.days.find((d) => d.dayIndex === dayIndexOf(date));
  if (!day) return null;
  const { rows } = await pool.query<{ exercise_id: string }>("SELECT exercise_id FROM planner.workout_logs WHERE user_id = $1 AND log_date = $2", [userId, date]);
  const done = new Set(rows.map((r) => r.exercise_id));
  return { ...day, exercises: day.exercises.map((e) => ({ ...e, done: done.has(e.id) })) };
}

const exerciseBody = z.object({
  dayIndex: z.number().int().min(0).max(6),
  name: safeText(80),
  sets: z.number().int().min(1).max(20).default(3),
  reps: safeText(20).default("10-12"),
  load: safeText(60).default("Bodyweight"),
  note: safeText(140, 0).default(""),
  icon: z.enum(ICONS).default("press"),
});
const exercisePatch = exerciseBody.partial().omit({ dayIndex: true });
const logBody = z.object({ date: isoDate, exerciseId: uuid, completed: z.boolean() });

export async function workoutRoutes(app: FastifyInstance, ctx: PlannerContext) {
  const { pool, upstreams } = ctx;

  app.get("/workouts", async (req) => ({ plan: await loadWorkoutPlan(pool, currentUser(req).id) }));

  app.post("/workouts/generate", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req) => {
    const u = currentUser(req);
    const userCtx = await upstreams.getPlanningContext(tokenOf(req), req.id);
    const p = userCtx.preferences;
    const setting = p.workoutSetting ?? "home";
    const experience = p.experience ?? "beginner";
    const days: PlannedWorkoutDay[] = generateWorkoutPlan({
      setting,
      experience,
      daysPerWeek: Math.max(1, p.workoutDays ?? 3),
      goal: userCtx.goal,
      limitations: p.limitations ?? [],
      exercises: EXERCISES,
      seed: hashSeed(`${u.id}:${Date.now()}`),
    });
    await withTransaction(pool, async (db) => {
      await db.query("DELETE FROM planner.workout_plans WHERE user_id = $1", [u.id]);
      const planId = randomUUID();
      await db.query("INSERT INTO planner.workout_plans (id, user_id, setting, experience, days) VALUES ($1,$2,$3,$4,$5)", [
        planId,
        u.id,
        setting,
        experience,
        JSON.stringify(days.map((d) => ({ dayIndex: d.dayIndex, kind: d.kind, focus: d.focus }))),
      ]);
      for (const d of days) {
        let pos = 0;
        for (const e of d.exercises) {
          await db.query(
            `INSERT INTO planner.workout_exercises (id, plan_id, user_id, day_index, position, slug, name, name_hi, icon, sets, reps, load, note)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
            [randomUUID(), planId, u.id, d.dayIndex, pos++, e.slug, e.name, e.nameHi ?? null, e.icon, e.sets, e.reps, e.load, e.note],
          );
        }
      }
    });
    return { plan: await loadWorkoutPlan(pool, u.id) };
  });

  app.post("/workouts/exercises", async (req, reply) => {
    const u = currentUser(req);
    const b = exerciseBody.parse(req.body);
    const plan = await loadWorkoutPlan(pool, u.id);
    if (!plan) throw notFound("Generate a workout plan first.");
    const { rows } = await pool.query<{ p: number }>(
      "SELECT COALESCE(max(position) + 1, 0) AS p FROM planner.workout_exercises WHERE plan_id = $1 AND day_index = $2",
      [plan.id, b.dayIndex],
    );
    await pool.query(
      `INSERT INTO planner.workout_exercises (id, plan_id, user_id, day_index, position, name, icon, sets, reps, load, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [randomUUID(), plan.id, u.id, b.dayIndex, rows[0]?.p ?? 0, b.name, b.icon, b.sets, b.reps, b.load, b.note],
    );
    return reply.status(201).send({ plan: await loadWorkoutPlan(pool, u.id) });
  });

  app.patch("/workouts/exercises/:id", async (req) => {
    const u = currentUser(req);
    const { id } = z.object({ id: uuid }).parse(req.params);
    const b = exercisePatch.parse(req.body);
    const { rowCount } = await pool.query(
      `UPDATE planner.workout_exercises SET name = COALESCE($3, name), sets = COALESCE($4, sets), reps = COALESCE($5, reps),
         load = COALESCE($6, load), note = COALESCE($7, note), icon = COALESCE($8, icon), name_hi = CASE WHEN $3 IS NULL THEN name_hi ELSE NULL END
       WHERE id = $1 AND user_id = $2`,
      [id, u.id, b.name ?? null, b.sets ?? null, b.reps ?? null, b.load ?? null, b.note ?? null, b.icon ?? null],
    );
    if (!rowCount) throw notFound("Exercise not found");
    return { plan: await loadWorkoutPlan(pool, u.id) };
  });

  app.delete("/workouts/exercises/:id", async (req) => {
    const u = currentUser(req);
    const { id } = z.object({ id: uuid }).parse(req.params);
    const { rowCount } = await pool.query("DELETE FROM planner.workout_exercises WHERE id = $1 AND user_id = $2", [id, u.id]);
    if (!rowCount) throw notFound("Exercise not found");
    return { plan: await loadWorkoutPlan(pool, u.id) };
  });

  app.put("/workouts/log", async (req) => {
    const u = currentUser(req);
    const b = logBody.parse(req.body);
    const { rows } = await pool.query("SELECT 1 FROM planner.workout_exercises WHERE id = $1 AND user_id = $2", [b.exerciseId, u.id]);
    if (!rows.length) throw notFound("Exercise not found");
    if (b.completed) {
      await pool.query("INSERT INTO planner.workout_logs (user_id, log_date, exercise_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING", [u.id, b.date, b.exerciseId]);
    } else {
      await pool.query("DELETE FROM planner.workout_logs WHERE user_id = $1 AND log_date = $2 AND exercise_id = $3", [u.id, b.date, b.exerciseId]);
    }
    return { workout: await loadWorkoutDay(pool, u.id, b.date) };
  });

  app.get("/workouts/log", async (req) => {
    const u = currentUser(req);
    const q = z
      .object({ from: isoDate, to: isoDate })
      .refine((x) => x.from <= x.to && daysBetween(x.from, x.to) <= 92, "Invalid range (max 92 days)")
      .parse(req.query);
    const { rows } = await pool.query(
      "SELECT log_date AS date, count(*)::int AS completed FROM planner.workout_logs WHERE user_id = $1 AND log_date BETWEEN $2 AND $3 GROUP BY log_date ORDER BY log_date",
      [u.id, q.from, q.to],
    );
    return { days: rows };
  });
}
