import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { addDays, changeOver, currentStreak, daysBetween, movingAverage, todayIn } from "@thalifit/core";
import {
  badRequest,
  bearerToken,
  createServer,
  createTokenVerifier,
  currentUser,
  isoDate,
  notFound,
  registerAuth,
  registerRateLimit,
  type DbPool,
  type Migration,
} from "@thalifit/shared";

export const PROGRESS_SCHEMA = "progress";
export const migrations: Migration[] = [
  {
    id: "001_init",
    sql: `
      CREATE TABLE progress.body_metrics (
        user_id uuid NOT NULL,
        measured_on date NOT NULL,
        weight_kg numeric(5,1) CHECK (weight_kg BETWEEN 25 AND 350),
        waist_cm numeric(5,1) CHECK (waist_cm BETWEEN 30 AND 250),
        hip_cm numeric(5,1) CHECK (hip_cm BETWEEN 30 AND 250),
        chest_cm numeric(5,1) CHECK (chest_cm BETWEEN 30 AND 250),
        body_fat_pct numeric(4,1) CHECK (body_fat_pct BETWEEN 2 AND 70),
        note text,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, measured_on)
      );
      CREATE TABLE progress.daily_checkins (
        user_id uuid NOT NULL,
        checkin_date date NOT NULL,
        water_ml int CHECK (water_ml BETWEEN 0 AND 15000),
        steps int CHECK (steps BETWEEN 0 AND 150000),
        sleep_hours numeric(3,1) CHECK (sleep_hours BETWEEN 0 AND 24),
        mood smallint CHECK (mood BETWEEN 1 AND 5),
        habits jsonb NOT NULL DEFAULT '{}'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, checkin_date)
      );
    `,
  },
];

export interface ProfileClient {
  /** Best-effort: keep the profile weight in sync so targets follow the user's progress. */
  syncWeight(token: string, requestId: string, weightKg: number): Promise<void>;
  getProfile(token: string, requestId: string): Promise<{ heightCm: number; targetWeightKg: number | null; timezone: string } | null>;
}

const range = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.from <= q.to, "from must be on or before to")
  .refine((q) => daysBetween(q.from, q.to) <= 400, "Range is limited to 400 days");

const metricBody = z
  .object({
    weightKg: z.number().min(25).max(350).nullable().optional(),
    waistCm: z.number().min(30).max(250).nullable().optional(),
    hipCm: z.number().min(30).max(250).nullable().optional(),
    chestCm: z.number().min(30).max(250).nullable().optional(),
    bodyFatPct: z.number().min(2).max(70).nullable().optional(),
    note: z.string().max(200).nullable().optional(),
  })
  .refine((b) => [b.weightKg, b.waistCm, b.hipCm, b.chestCm, b.bodyFatPct].some((v) => typeof v === "number"), "Enter at least one measurement");

const HABIT_KEYS = ["noSugar", "noFried", "veggiesEveryMeal", "mindfulEating", "stretch", "noLateSnack", "sunlight", "meditation"] as const;
const checkinBody = z.object({
  waterMl: z.number().int().min(0).max(15000).nullable().optional(),
  steps: z.number().int().min(0).max(150000).nullable().optional(),
  sleepHours: z.number().min(0).max(24).nullable().optional(),
  mood: z.number().int().min(1).max(5).nullable().optional(),
  // partialRecord: zod 4 makes enum-keyed records exhaustive by default
  habits: z.partialRecord(z.enum(HABIT_KEYS), z.boolean()).optional(),
});

const metricDto = (r: Record<string, unknown>) => ({
  date: r.measured_on as string,
  weightKg: r.weight_kg === null ? null : Number(r.weight_kg),
  waistCm: r.waist_cm === null ? null : Number(r.waist_cm),
  hipCm: r.hip_cm === null ? null : Number(r.hip_cm),
  chestCm: r.chest_cm === null ? null : Number(r.chest_cm),
  bodyFatPct: r.body_fat_pct === null ? null : Number(r.body_fat_pct),
  note: (r.note as string | null) ?? null,
});

const checkinDto = (r: Record<string, unknown>) => ({
  date: r.checkin_date as string,
  waterMl: r.water_ml as number | null,
  steps: r.steps as number | null,
  sleepHours: r.sleep_hours === null ? null : Number(r.sleep_hours),
  mood: r.mood as number | null,
  habits: r.habits as Record<string, boolean>,
});

export async function buildProgressApp(deps: {
  config: { LOG_LEVEL: string; REDIS_URL?: string; JWT_PUBLIC_KEY: string; JWT_ISSUER: string; JWT_AUDIENCE: string };
  pool: DbPool;
  profile: ProfileClient;
}): Promise<FastifyInstance> {
  const { config, pool, profile } = deps;
  const app = createServer({ service: "progress", logLevel: config.LOG_LEVEL, readinessCheck: async () => void (await pool.query("SELECT 1")) });
  await registerRateLimit(app, { redisUrl: config.REDIS_URL, max: 300, timeWindow: "1 minute", keyPrefix: "rl:progress" });
  registerAuth(app, await createTokenVerifier({ publicKeyPem: config.JWT_PUBLIC_KEY, issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE }));

  /** Reject dates in the future (allow +1 day for timezones ahead of IST). */
  const notFuture = (date: string) => {
    if (date > addDays(todayIn("Pacific/Kiritimati"), 0)) throw badRequest("You can't log measurements for a future date.");
  };

  await app.register(
    async (r) => {
      r.addHook("preHandler", r.authenticate);

      r.get("/progress/metrics", async (req) => {
        const u = currentUser(req);
        const q = range.parse(req.query);
        const { rows } = await pool.query("SELECT * FROM progress.body_metrics WHERE user_id = $1 AND measured_on BETWEEN $2 AND $3 ORDER BY measured_on", [u.id, q.from, q.to]);
        return { items: rows.map(metricDto) };
      });

      r.put("/progress/metrics/:date", async (req) => {
        const u = currentUser(req);
        const { date } = z.object({ date: isoDate }).parse(req.params);
        notFuture(date);
        const b = metricBody.parse(req.body);
        const { rows } = await pool.query(
          `INSERT INTO progress.body_metrics (user_id, measured_on, weight_kg, waist_cm, hip_cm, chest_cm, body_fat_pct, note)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (user_id, measured_on) DO UPDATE SET
             weight_kg = COALESCE(EXCLUDED.weight_kg, progress.body_metrics.weight_kg),
             waist_cm = COALESCE(EXCLUDED.waist_cm, progress.body_metrics.waist_cm),
             hip_cm = COALESCE(EXCLUDED.hip_cm, progress.body_metrics.hip_cm),
             chest_cm = COALESCE(EXCLUDED.chest_cm, progress.body_metrics.chest_cm),
             body_fat_pct = COALESCE(EXCLUDED.body_fat_pct, progress.body_metrics.body_fat_pct),
             note = COALESCE(EXCLUDED.note, progress.body_metrics.note), updated_at = now()
           RETURNING *`,
          [u.id, date, b.weightKg ?? null, b.waistCm ?? null, b.hipCm ?? null, b.chestCm ?? null, b.bodyFatPct ?? null, b.note ?? null],
        );
        let profileSynced = false;
        if (typeof b.weightKg === "number") {
          const { rows: latest } = await pool.query<{ measured_on: string }>(
            "SELECT measured_on FROM progress.body_metrics WHERE user_id = $1 AND weight_kg IS NOT NULL ORDER BY measured_on DESC LIMIT 1",
            [u.id],
          );
          const token = bearerToken(req);
          if (latest[0]?.measured_on === date && token) {
            try {
              await profile.syncWeight(token, req.id, b.weightKg);
              profileSynced = true;
            } catch (err) {
              req.log.warn({ err }, "could not sync weight to profile (will retry on next weigh-in)");
            }
          }
        }
        return { item: metricDto(rows[0]!), profileSynced };
      });

      r.delete("/progress/metrics/:date", async (req, reply) => {
        const u = currentUser(req);
        const { date } = z.object({ date: isoDate }).parse(req.params);
        const { rowCount } = await pool.query("DELETE FROM progress.body_metrics WHERE user_id = $1 AND measured_on = $2", [u.id, date]);
        if (!rowCount) throw notFound("No measurement on that date");
        return reply.status(204).send();
      });

      r.get("/progress/checkins", async (req) => {
        const u = currentUser(req);
        const q = range.parse(req.query);
        const { rows } = await pool.query("SELECT * FROM progress.daily_checkins WHERE user_id = $1 AND checkin_date BETWEEN $2 AND $3 ORDER BY checkin_date", [u.id, q.from, q.to]);
        return { items: rows.map(checkinDto) };
      });

      r.put("/progress/checkins/:date", async (req) => {
        const u = currentUser(req);
        const { date } = z.object({ date: isoDate }).parse(req.params);
        notFuture(date);
        const b = checkinBody.parse(req.body);
        const { rows } = await pool.query(
          `INSERT INTO progress.daily_checkins (user_id, checkin_date, water_ml, steps, sleep_hours, mood, habits)
           VALUES ($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT (user_id, checkin_date) DO UPDATE SET
             water_ml = COALESCE(EXCLUDED.water_ml, progress.daily_checkins.water_ml),
             steps = COALESCE(EXCLUDED.steps, progress.daily_checkins.steps),
             sleep_hours = COALESCE(EXCLUDED.sleep_hours, progress.daily_checkins.sleep_hours),
             mood = COALESCE(EXCLUDED.mood, progress.daily_checkins.mood),
             habits = progress.daily_checkins.habits || EXCLUDED.habits,
             updated_at = now()
           RETURNING *`,
          [u.id, date, b.waterMl ?? null, b.steps ?? null, b.sleepHours ?? null, b.mood ?? null, JSON.stringify(b.habits ?? {})],
        );
        return { item: checkinDto(rows[0]!) };
      });

      r.get("/progress/summary", async (req) => {
        const u = currentUser(req);
        const { today } = z.object({ today: isoDate }).parse(req.query);
        const { rows: weights } = await pool.query<{ measured_on: string; weight_kg: number }>(
          "SELECT measured_on, weight_kg FROM progress.body_metrics WHERE user_id = $1 AND weight_kg IS NOT NULL ORDER BY measured_on",
          [u.id],
        );
        const points = weights.map((w) => ({ date: w.measured_on, weightKg: Number(w.weight_kg) }));
        const { rows: active } = await pool.query<{ d: string }>(
          `SELECT checkin_date AS d FROM progress.daily_checkins WHERE user_id = $1 AND checkin_date > $2::date - 400
           UNION SELECT measured_on FROM progress.body_metrics WHERE user_id = $1 AND measured_on > $2::date - 400`,
          [u.id, today],
        );
        const token = bearerToken(req);
        const prof = token ? await profile.getProfile(token, req.id).catch(() => null) : null;
        const latest = points.at(-1) ?? null;
        const bmi = latest && prof ? Math.round((latest.weightKg / (prof.heightCm / 100) ** 2) * 10) / 10 : null;
        return {
          latest,
          start: points[0] ?? null,
          totalChangeKg: latest && points[0] ? Math.round((latest.weightKg - points[0].weightKg) * 10) / 10 : null,
          change7dKg: changeOver(points, 7),
          change30dKg: changeOver(points, 30),
          targetWeightKg: prof?.targetWeightKg ?? null,
          bmi,
          trend: movingAverage(points.filter((p) => daysBetween(p.date, today) <= 120)),
          streakDays: currentStreak(active.map((a) => a.d), today),
        };
      });

      r.get("/account/data", async (req) => {
        const u = currentUser(req);
        const m = await pool.query("SELECT * FROM progress.body_metrics WHERE user_id = $1 ORDER BY measured_on", [u.id]);
        const c = await pool.query("SELECT * FROM progress.daily_checkins WHERE user_id = $1 ORDER BY checkin_date", [u.id]);
        return { bodyMetrics: m.rows.map(metricDto), checkins: c.rows.map(checkinDto) };
      });

      r.delete("/account/data", async (req, reply) => {
        const u = currentUser(req);
        await pool.query("DELETE FROM progress.body_metrics WHERE user_id = $1", [u.id]);
        await pool.query("DELETE FROM progress.daily_checkins WHERE user_id = $1", [u.id]);
        return reply.status(204).send();
      });
    },
    { prefix: "/v1" },
  );
  return app;
}
