import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { todayIn, weekStart } from "@thalifit/core";
import {
  createServer,
  createTokenVerifier,
  currentUser,
  isoDate,
  notFound,
  registerAuth,
  registerRateLimit,
  type DbPool,
} from "@thalifit/shared";
import type { Upstreams } from "./clients.js";
import { buildPlanWorkbook } from "./export.js";
import { loadPlan } from "./plan-repo.js";
import { diaryRoutes } from "./routes-diary.js";
import { mealRoutes } from "./routes-meals.js";
import { loadWorkoutDay, workoutRoutes } from "./routes-workouts.js";

export interface PlannerConfig {
  LOG_LEVEL: string;
  REDIS_URL?: string;
  JWT_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
}

export interface PlannerContext {
  pool: DbPool;
  upstreams: Upstreams;
}

export async function buildPlannerApp(deps: { config: PlannerConfig; pool: DbPool; upstreams: Upstreams }): Promise<FastifyInstance> {
  const { config, pool } = deps;
  const app = createServer({ service: "planner", logLevel: config.LOG_LEVEL, readinessCheck: async () => void (await pool.query("SELECT 1")) });
  await registerRateLimit(app, { redisUrl: config.REDIS_URL, max: 300, timeWindow: "1 minute", keyPrefix: "rl:planner" });
  registerAuth(app, await createTokenVerifier({ publicKeyPem: config.JWT_PUBLIC_KEY, issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE }));
  const ctx: PlannerContext = { pool, upstreams: deps.upstreams };

  await app.register(
    async (r) => {
      r.addHook("preHandler", r.authenticate);
      await mealRoutes(r, ctx);
      await diaryRoutes(r, ctx);
      await workoutRoutes(r, ctx);

      r.get("/exports/plan.xlsx", async (req, reply) => {
        const u = currentUser(req);
        const q = z.object({ weekStart: isoDate.optional(), name: z.string().max(80).optional() }).parse(req.query);
        const ws = weekStart(q.weekStart ?? todayIn());
        const plan = await loadPlan(pool, u.id, ws);
        if (!plan) throw notFound("No plan for this week yet.");
        const workouts = await Promise.all(plan.days.map((d) => loadWorkoutDay(pool, u.id, d.date)));
        const buf = await buildPlanWorkbook(plan, {
          name: q.name ?? "",
          workouts: workouts.filter((w): w is NonNullable<typeof w> => !!w),
        });
        return reply
          .header("content-type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
          .header("content-disposition", `attachment; filename="ThaliFit-plan-${ws}.xlsx"`)
          .send(buf);
      });

      r.get("/account/data", async (req) => {
        const u = currentUser(req);
        const q = (sql: string) => pool.query(sql, [u.id]).then((x) => x.rows);
        return {
          mealPlans: await q("SELECT id, week_start, targets, fasting_days, generated_at FROM planner.meal_plans WHERE user_id = $1"),
          planItems: await q("SELECT plan_id, day_index, slot, name, qty, basis FROM planner.plan_items WHERE user_id = $1"),
          diary: await q("SELECT entry_date, slot, name, qty, basis, kcal, protein FROM planner.diary_entries WHERE user_id = $1 ORDER BY entry_date"),
          workoutPlan: await q("SELECT setting, experience, days, generated_at FROM planner.workout_plans WHERE user_id = $1"),
          workoutLogs: await q("SELECT log_date, exercise_id FROM planner.workout_logs WHERE user_id = $1"),
        };
      });

      r.delete("/account/data", async (req, reply) => {
        const u = currentUser(req);
        await pool.query("DELETE FROM planner.workout_logs WHERE user_id = $1", [u.id]);
        await pool.query("DELETE FROM planner.workout_plans WHERE user_id = $1", [u.id]);
        await pool.query("DELETE FROM planner.diary_entries WHERE user_id = $1", [u.id]);
        await pool.query("DELETE FROM planner.meal_plans WHERE user_id = $1", [u.id]);
        return reply.status(204).send();
      });
    },
    { prefix: "/v1" },
  );
  return app;
}
