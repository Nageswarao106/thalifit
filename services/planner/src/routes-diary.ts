import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { SLOTS, dayIndexOf, daysBetween, macrosForQty, roundMacros, sumMacros, weekStart, type Basis, type Macros } from "@thalifit/core";
import { badRequest, currentUser, isoDate, notFound, uuid } from "@thalifit/shared";
import type { PlannerContext } from "./app.js";
import { loadPlan } from "./plan-repo.js";
import { tokenOf } from "./routes-meals.js";
import { loadWorkoutDay } from "./routes-workouts.js";

interface DiaryRow {
  id: string;
  entry_date: string;
  slot: string;
  food_id: string | null;
  slug: string | null;
  name: string;
  basis: Basis;
  piece_name: string | null;
  qty: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  plan_item_id: string | null;
  created_at: Date;
}

function diaryDto(r: DiaryRow) {
  const per: Macros = { kcal: Number(r.kcal), protein: Number(r.protein), carbs: Number(r.carbs), fat: Number(r.fat), fiber: Number(r.fiber) };
  return {
    id: r.id,
    date: r.entry_date,
    slot: r.slot,
    foodId: r.food_id,
    slug: r.slug,
    name: r.name,
    basis: r.basis,
    pieceName: r.piece_name,
    qty: Number(r.qty),
    per,
    totals: roundMacros(macrosForQty(per, r.basis, Number(r.qty))),
    planItemId: r.plan_item_id,
    createdAt: r.created_at,
  };
}

const dateQuery = z.object({ date: isoDate });
const addBody = z.object({ date: isoDate, slot: z.enum(SLOTS), foodId: uuid, qty: z.number().positive().max(5000) });
const fromPlanBody = z.object({ date: isoDate, planItemIds: z.array(uuid).min(1).max(50) });
const patchBody = z.object({ qty: z.number().positive().max(5000) });
const rangeQuery = z
  .object({ from: isoDate, to: isoDate })
  .refine((q) => q.from <= q.to, "from must be before to")
  .refine((q) => daysBetween(q.from, q.to) <= 92, "Range is limited to 92 days");

export async function diaryRoutes(app: FastifyInstance, ctx: PlannerContext) {
  const { pool, upstreams } = ctx;

  async function entriesFor(userId: string, date: string) {
    const { rows } = await pool.query<DiaryRow>(
      "SELECT * FROM planner.diary_entries WHERE user_id = $1 AND entry_date = $2 ORDER BY created_at",
      [userId, date],
    );
    const entries = rows.map(diaryDto);
    return { entries, totals: roundMacros(sumMacros(entries.map((e) => e.totals))) };
  }

  app.get("/diary", async (req) => {
    const u = currentUser(req);
    const { date } = dateQuery.parse(req.query);
    return { date, ...(await entriesFor(u.id, date)) };
  });

  app.post("/diary", async (req, reply) => {
    const u = currentUser(req);
    const b = addBody.parse(req.body);
    const [food] = await upstreams.lookupFoods(tokenOf(req), req.id, [b.foodId]);
    if (!food) throw notFound("Food not found");
    await pool.query(
      `INSERT INTO planner.diary_entries (id, user_id, entry_date, slot, food_id, slug, name, basis, piece_name, qty, kcal, protein, carbs, fat, fiber)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [randomUUID(), u.id, b.date, b.slot, food.id, food.slug, food.name, food.basis, food.pieceName ?? null, b.qty, food.kcal, food.protein, food.carbs, food.fat, food.fiber],
    );
    return reply.status(201).send({ date: b.date, ...(await entriesFor(u.id, b.date)) });
  });

  /** "I ate this" from the plan — copies a snapshot so later plan edits don't rewrite history. */
  app.post("/diary/from-plan", async (req, reply) => {
    const u = currentUser(req);
    const b = fromPlanBody.parse(req.body);
    const { rows } = await pool.query(
      `INSERT INTO planner.diary_entries (id, user_id, entry_date, slot, food_id, slug, name, basis, piece_name, qty, kcal, protein, carbs, fat, fiber, plan_item_id)
       SELECT gen_random_uuid(), i.user_id, $3::date, i.slot, i.food_id, i.slug, i.name, i.basis, i.piece_name, i.qty, i.kcal, i.protein, i.carbs, i.fat, i.fiber, i.id
       FROM planner.plan_items i JOIN planner.meal_plans p ON p.id = i.plan_id
       WHERE i.id = ANY($1::uuid[]) AND i.user_id = $2 AND i.qty > 0
         AND p.week_start = $4::date AND i.day_index = $5
       ON CONFLICT DO NOTHING RETURNING id`,
      [b.planItemIds, u.id, b.date, weekStart(b.date), dayIndexOf(b.date)],
    );
    if (!rows.length) {
      const { rows: exists } = await pool.query("SELECT 1 FROM planner.diary_entries WHERE user_id = $1 AND entry_date = $2 AND plan_item_id = ANY($3::uuid[])", [u.id, b.date, b.planItemIds]);
      if (!exists.length) throw badRequest("Those plan items do not belong to this date.");
    }
    return reply.status(201).send({ date: b.date, ...(await entriesFor(u.id, b.date)) });
  });

  app.patch("/diary/:id", async (req) => {
    const u = currentUser(req);
    const { id } = z.object({ id: uuid }).parse(req.params);
    const { qty } = patchBody.parse(req.body);
    const { rows } = await pool.query<{ entry_date: string }>("UPDATE planner.diary_entries SET qty = $3 WHERE id = $1 AND user_id = $2 RETURNING entry_date", [id, u.id, qty]);
    if (!rows[0]) throw notFound("Entry not found");
    return { date: rows[0].entry_date, ...(await entriesFor(u.id, rows[0].entry_date)) };
  });

  app.delete("/diary/:id", async (req) => {
    const u = currentUser(req);
    const { id } = z.object({ id: uuid }).parse(req.params);
    const { rows } = await pool.query<{ entry_date: string }>("DELETE FROM planner.diary_entries WHERE id = $1 AND user_id = $2 RETURNING entry_date", [id, u.id]);
    if (!rows[0]) throw notFound("Entry not found");
    return { date: rows[0].entry_date, ...(await entriesFor(u.id, rows[0].entry_date)) };
  });

  app.get("/diary/summary", async (req) => {
    const u = currentUser(req);
    const q = rangeQuery.parse(req.query);
    const { rows } = await pool.query(
      `SELECT entry_date AS date, count(*)::int AS entries,
         round(sum(CASE WHEN basis = 'piece' THEN qty * kcal ELSE qty / 100 * kcal END))::int AS kcal,
         round(sum(CASE WHEN basis = 'piece' THEN qty * protein ELSE qty / 100 * protein END), 1)::float AS protein,
         round(sum(CASE WHEN basis = 'piece' THEN qty * carbs ELSE qty / 100 * carbs END), 1)::float AS carbs,
         round(sum(CASE WHEN basis = 'piece' THEN qty * fat ELSE qty / 100 * fat END), 1)::float AS fat,
         round(sum(CASE WHEN basis = 'piece' THEN qty * fiber ELSE qty / 100 * fiber END), 1)::float AS fiber
       FROM planner.diary_entries WHERE user_id = $1 AND entry_date BETWEEN $2 AND $3
       GROUP BY entry_date ORDER BY entry_date`,
      [u.id, q.from, q.to],
    );
    return { from: q.from, to: q.to, days: rows };
  });

  /** One call for the dashboard: today's planned meals (with eaten flags), diary totals and workout. */
  app.get("/today", async (req) => {
    const u = currentUser(req);
    const { date } = dateQuery.parse(req.query);
    const [plan, diary, workout] = await Promise.all([
      loadPlan(pool, u.id, weekStart(date)),
      entriesFor(u.id, date),
      loadWorkoutDay(pool, u.id, date),
    ]);
    const eaten = new Map(diary.entries.filter((e) => e.planItemId).map((e) => [e.planItemId!, e.id]));
    const day = plan?.days[dayIndexOf(date)];
    return {
      date,
      dayIndex: dayIndexOf(date),
      planId: plan?.id ?? null,
      planTargets: plan?.targets ?? null,
      isFasting: day?.isFasting ?? false,
      meals: (day?.meals ?? []).map((m) => ({
        ...m,
        items: m.items.map((i) => ({ ...i, eatenEntryId: eaten.get(i.id) ?? null })),
      })),
      diary,
      workout,
    };
  });
}
