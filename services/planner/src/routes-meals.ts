import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  SLOTS,
  generateMealPlan,
  hashSeed,
  isFoodAllowed,
  todayIn,
  weekStart as weekStartOf,
  type CatalogFood,
  type PlannedMeal,
  type Slot,
} from "@thalifit/core";
import {
  AppError,
  badRequest,
  bearerToken,
  currentUser,
  isoDate,
  notFound,
  safeText,
  unauthorized,
  uuid,
  withTransaction,
  type DbClient,
} from "@thalifit/shared";
import type { PlannerContext } from "./app.js";
import type { RemoteFood, UserPlanningContext } from "./clients.js";
import { loadPlan, type MealPlanRow } from "./plan-repo.js";

const weekQuery = z.object({ weekStart: isoDate.optional() });
const generateBody = z.object({ weekStart: isoDate.optional(), seed: z.number().int().min(0).max(2 ** 31).optional() }).default({});
const itemPatch = z.object({ qty: z.number().min(0).max(5000).optional(), name: safeText(80).optional() });
const addItemBody = z.object({ dayIndex: z.number().int().min(0).max(6), slot: z.enum(SLOTS), foodId: uuid, qty: z.number().positive().max(5000) });
const swapBody = z.object({ dayIndex: z.number().int().min(0).max(6), slot: z.enum(SLOTS) });

export function tokenOf(req: FastifyRequest): string {
  const t = bearerToken(req);
  if (!t) throw unauthorized();
  return t;
}

export function prefsForPlanning(ctx: UserPlanningContext) {
  const p = ctx.preferences;
  return {
    dietType: p.dietType,
    religious: p.religious ?? [],
    allergies: p.allergies ?? [],
    excludeSlugs: p.excludeFoods ?? [],
    zones: p.zones?.length ? p.zones : ["pan_indian" as const],
    cuisines: p.cuisines ?? [],
    mealsPerDay: p.mealsPerDay ?? 4,
    fastingDays: p.fastingDays ?? [],
  };
}

async function insertMeals(db: DbClient, planId: string, userId: string, dayIndex: number, meals: PlannedMeal[], foods: Map<string, RemoteFood>) {
  for (const meal of meals) {
    let position = 0;
    for (const it of meal.items) {
      const f = foods.get(it.slug);
      await db.query(
        `INSERT INTO planner.plan_items (id, plan_id, user_id, day_index, slot, position, food_id, slug, name, name_hi, basis, piece_name,
            grams_per_piece, step, qty, kcal, protein, carbs, fat, fiber, booster)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21)`,
        [
          randomUUID(),
          planId,
          userId,
          dayIndex,
          meal.slot,
          position++,
          f?.id ?? null,
          it.slug,
          it.name,
          it.nameHi ?? null,
          it.basis,
          it.pieceName ?? null,
          it.gramsPerPiece ?? null,
          it.step,
          it.qty,
          it.per.kcal,
          it.per.protein,
          it.per.carbs,
          it.per.fat,
          it.per.fiber,
          it.booster ?? false,
        ],
      );
    }
  }
}

export async function mealRoutes(app: FastifyInstance, ctx: PlannerContext) {
  const { pool, upstreams } = ctx;

  async function resolveWeek(req: FastifyRequest, weekStart?: string, timezone?: string) {
    const ws = weekStartOf(weekStart ?? todayIn(timezone ?? "Asia/Kolkata"));
    if (weekStart && ws !== weekStart) req.log.debug({ weekStart, normalised: ws }, "week start normalised to Monday");
    return ws;
  }

  app.get("/plans", async (req) => {
    const u = currentUser(req);
    const q = weekQuery.parse(req.query);
    const ws = await resolveWeek(req, q.weekStart);
    return { plan: await loadPlan(pool, u.id, ws) };
  });

  app.post("/plans/generate", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req) => {
    const u = currentUser(req);
    const body = generateBody.parse(req.body ?? {});
    const token = tokenOf(req);
    const [userCtx, catalog] = await Promise.all([
      upstreams.getPlanningContext(token, req.id),
      upstreams.getPlanningCatalog(token, req.id),
    ]);
    const ws = await resolveWeek(req, body.weekStart, userCtx.timezone);
    const foods = new Map<string, RemoteFood>(catalog.foods.map((f) => [f.slug, f]));
    const prefs = prefsForPlanning(userCtx);
    const seed = body.seed ?? hashSeed(`${u.id}:${ws}:${Date.now()}`);
    const { days, warnings } = generateMealPlan({
      targets: userCtx.targets,
      mealSplit: userCtx.targets.mealSplit,
      prefs,
      templates: catalog.templates,
      foods: foods as Map<string, CatalogFood>,
      proteinBoosters: catalog.proteinBoosters,
      seed,
    });
    const meta: MealPlanRow["meal_meta"] = {};
    for (const d of days) for (const m of d.meals) {
      const t = catalog.templates.find((x) => x.slug === m.templateSlug);
      meta[`${d.dayIndex}:${m.slot}`] = { templateSlug: m.templateSlug, templateName: m.templateName, templateNameHi: t?.nameHi ?? null };
    }
    const targetsSnapshot = {
      calories: userCtx.targets.calories,
      protein: userCtx.targets.protein,
      carbs: userCtx.targets.carbs,
      fat: userCtx.targets.fat,
      fiber: userCtx.targets.fiber,
      waterMl: userCtx.targets.waterMl,
    };
    await withTransaction(pool, async (db) => {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`plan:${u.id}:${ws}`]);
      await db.query("DELETE FROM planner.meal_plans WHERE user_id = $1 AND week_start = $2", [u.id, ws]);
      const planId = randomUUID();
      await db.query(
        `INSERT INTO planner.meal_plans (id, user_id, week_start, targets, fasting_days, meal_meta, warnings) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [planId, u.id, ws, JSON.stringify(targetsSnapshot), prefs.fastingDays, JSON.stringify(meta), JSON.stringify(warnings)],
      );
      for (const d of days) await insertMeals(db, planId, u.id, d.dayIndex, d.meals, foods);
    });
    return { plan: await loadPlan(pool, u.id, ws) };
  });

  /** Swap one meal for a different template, scaled to that meal's share of the day. */
  app.post("/plans/:planId/swap", async (req) => {
    const u = currentUser(req);
    const { planId } = z.object({ planId: uuid }).parse(req.params);
    const { dayIndex, slot } = swapBody.parse(req.body);
    const { rows } = await pool.query<MealPlanRow>("SELECT * FROM planner.meal_plans WHERE id = $1 AND user_id = $2", [planId, u.id]);
    const plan = rows[0];
    if (!plan) throw notFound("Plan not found");
    const token = tokenOf(req);
    const [userCtx, catalog] = await Promise.all([upstreams.getPlanningContext(token, req.id), upstreams.getPlanningCatalog(token, req.id)]);
    const share = userCtx.targets.mealSplit[slot as Slot];
    if (!share) throw badRequest("This meal is not part of your schedule.");
    const current = plan.meal_meta[`${dayIndex}:${slot}`]?.templateSlug;
    const isFasting = plan.fasting_days.includes(dayIndex);
    const foods = new Map<string, RemoteFood>(catalog.foods.map((f) => [f.slug, f]));
    const prefs = prefsForPlanning(userCtx);
    const templates = catalog.templates.filter((t) => t.slot === slot && t.slug !== current);
    const { days } = generateMealPlan({
      targets: { calories: userCtx.targets.calories, protein: userCtx.targets.protein * share },
      mealSplit: { [slot]: share },
      prefs: { ...prefs, fastingDays: isFasting ? [0] : [] },
      templates,
      foods: foods as Map<string, CatalogFood>,
      proteinBoosters: [],
      seed: hashSeed(`${planId}:${dayIndex}:${slot}:${Date.now()}`),
      days: 1,
    });
    const meal = days[0]?.meals[0];
    if (!meal?.templateSlug) throw new AppError(409, "NO_ALTERNATIVE", "No other meal option matches your preferences for this slot.");
    await withTransaction(pool, async (db) => {
      await db.query("DELETE FROM planner.plan_items WHERE plan_id = $1 AND day_index = $2 AND slot = $3", [planId, dayIndex, slot]);
      await insertMeals(db, planId, u.id, dayIndex, [meal], foods);
      const t = catalog.templates.find((x) => x.slug === meal.templateSlug);
      await db.query(
        `UPDATE planner.meal_plans SET meal_meta = jsonb_set(meal_meta, $2, $3::jsonb, true), updated_at = now() WHERE id = $1`,
        [planId, `{${dayIndex}:${slot}}`, JSON.stringify({ templateSlug: meal.templateSlug, templateName: meal.templateName, templateNameHi: t?.nameHi ?? null })],
      );
    });
    return { plan: await loadPlan(pool, u.id, plan.week_start) };
  });

  app.post("/plans/:planId/items", async (req, reply) => {
    const u = currentUser(req);
    const { planId } = z.object({ planId: uuid }).parse(req.params);
    const body = addItemBody.parse(req.body);
    const { rows } = await pool.query<MealPlanRow>("SELECT * FROM planner.meal_plans WHERE id = $1 AND user_id = $2", [planId, u.id]);
    if (!rows[0]) throw notFound("Plan not found");
    const [food] = await upstreams.lookupFoods(tokenOf(req), req.id, [body.foodId]);
    if (!food) throw notFound("Food not found");
    const userCtx = await upstreams.getPlanningContext(tokenOf(req), req.id);
    const allowed = isFoodAllowed(food, { dietType: userCtx.preferences.dietType, religious: userCtx.preferences.religious, allergies: userCtx.preferences.allergies });
    const { rows: pos } = await pool.query<{ p: number }>(
      "SELECT COALESCE(max(position) + 1, 0) AS p FROM planner.plan_items WHERE plan_id = $1 AND day_index = $2 AND slot = $3",
      [planId, body.dayIndex, body.slot],
    );
    await pool.query(
      `INSERT INTO planner.plan_items (id, plan_id, user_id, day_index, slot, position, food_id, slug, name, name_hi, basis, piece_name,
          grams_per_piece, step, qty, kcal, protein, carbs, fat, fiber)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)`,
      [
        randomUUID(), planId, u.id, body.dayIndex, body.slot, pos[0]?.p ?? 0, food.id, food.slug, food.name, food.nameHi ?? null,
        food.basis, food.pieceName ?? null, food.gramsPerPiece ?? null, food.basis === "piece" ? 1 : 10, body.qty,
        food.kcal, food.protein, food.carbs, food.fat, food.fiber,
      ],
    );
    await pool.query("UPDATE planner.meal_plans SET updated_at = now() WHERE id = $1", [planId]);
    return reply.status(201).send({ plan: await loadPlan(pool, u.id, rows[0].week_start), warning: allowed ? null : "DIET_MISMATCH" });
  });

  app.patch("/plans/items/:id", async (req) => {
    const u = currentUser(req);
    const { id } = z.object({ id: uuid }).parse(req.params);
    const body = itemPatch.parse(req.body);
    const { rows } = await pool.query<{ week_start: string }>(
      `UPDATE planner.plan_items i SET qty = COALESCE($3, qty), name = COALESCE($4, name)
       FROM planner.meal_plans p WHERE i.id = $1 AND i.user_id = $2 AND p.id = i.plan_id RETURNING p.week_start`,
      [id, u.id, body.qty ?? null, body.name ?? null],
    );
    if (!rows[0]) throw notFound("Item not found");
    return { plan: await loadPlan(pool, u.id, rows[0].week_start) };
  });

  app.delete("/plans/items/:id", async (req) => {
    const u = currentUser(req);
    const { id } = z.object({ id: uuid }).parse(req.params);
    const { rows } = await pool.query<{ week_start: string }>(
      `DELETE FROM planner.plan_items i USING planner.meal_plans p WHERE i.id = $1 AND i.user_id = $2 AND p.id = i.plan_id RETURNING p.week_start`,
      [id, u.id],
    );
    if (!rows[0]) throw notFound("Item not found");
    return { plan: await loadPlan(pool, u.id, rows[0].week_start) };
  });
}
