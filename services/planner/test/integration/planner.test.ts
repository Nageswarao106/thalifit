import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import ExcelJS from "exceljs";
import { FOODS, MEAL_TEMPLATES, PROTEIN_BOOSTERS } from "@thalifit/catalog";
import { addDays, computeTargets } from "@thalifit/core";
import { runMigrations, type DbPool } from "@thalifit/shared";
import { buildPlannerApp } from "../../src/app.js";
import type { RemoteFood, Upstreams, UserPlanningContext } from "../../src/clients.js";
import { PLANNER_SCHEMA, migrations } from "../../src/migrations.js";
import { freshSchema, signTestToken, testKeys } from "../../../../test-utils/index.js";

const keys = testKeys();
const remoteFoods: RemoteFood[] = FOODS.map((f) => ({ ...f, id: randomUUID(), custom: false }));
const byId = new Map(remoteFoods.map((f) => [f.id, f]));
const WEEK = "2026-12-07"; // a Monday

let prefs: UserPlanningContext["preferences"] = { dietType: "vegetarian", zones: ["north"], fastingDays: [3], workoutSetting: "gym", experience: "intermediate", workoutDays: 4 };
const upstreams: Upstreams = {
  getPlanningContext: async () => ({
    targets: { ...computeTargets({ sex: "male", age: 30, heightCm: 178, weightKg: 97, activity: "moderate", goal: "lose", pace: "fast", workoutDaysPerWeek: 4 }), overridden: [], age: 30 },
    preferences: prefs,
    timezone: "Asia/Kolkata",
    goal: "lose",
  }),
  getPlanningCatalog: async () => ({ templates: MEAL_TEMPLATES, foods: remoteFoods, proteinBoosters: PROTEIN_BOOSTERS }),
  lookupFoods: async (_t, _r, ids) => ids.map((id) => byId.get(id)).filter((f): f is RemoteFood => !!f),
};

let app: FastifyInstance;
let pool: DbPool;
let auth: Record<string, string>;
let other: Record<string, string>;

beforeAll(async () => {
  pool = await freshSchema(PLANNER_SCHEMA);
  await runMigrations(pool, PLANNER_SCHEMA, migrations);
  app = await buildPlannerApp({
    config: { LOG_LEVEL: "silent", JWT_PUBLIC_KEY: keys.publicKeyPem, JWT_ISSUER: "thalifit-auth", JWT_AUDIENCE: "thalifit-api" },
    pool,
    upstreams,
  });
  auth = { authorization: `Bearer ${await signTestToken(keys.privateKeyPem)}` };
  other = { authorization: `Bearer ${await signTestToken(keys.privateKeyPem)}` };
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("meal plans", () => {
  let plan: { id: string; days: { dayIndex: number; isFasting: boolean; meals: { slot: string; items: { id: string; slug: string; qty: number; totals: { kcal: number } }[] }[]; totals: { kcal: number } }[] };

  it("returns null before generation", async () => {
    const res = await app.inject({ method: "GET", url: `/v1/plans?weekStart=${WEEK}`, headers: auth });
    expect(res.json().plan).toBeNull();
  });

  it("generates a 7-day plan normalised to Monday", async () => {
    const res = await app.inject({ method: "POST", url: "/v1/plans/generate", headers: auth, payload: { weekStart: addDays(WEEK, 2), seed: 5 } });
    expect(res.statusCode).toBe(200);
    plan = res.json().plan;
    expect(res.json().plan.weekStart).toBe(WEEK);
    expect(plan.days).toHaveLength(7);
    expect(plan.days[3]!.isFasting).toBe(true);
    for (const d of plan.days) expect(d.meals.map((m) => m.slot)).toEqual(["breakfast", "lunch", "snack", "dinner"]);
  });

  it("regenerating replaces the week (no duplicates)", async () => {
    await app.inject({ method: "POST", url: "/v1/plans/generate", headers: auth, payload: { weekStart: WEEK, seed: 6 } });
    const res = await app.inject({ method: "POST", url: "/v1/plans/generate", headers: auth, payload: { weekStart: WEEK, seed: 5 } });
    plan = res.json().plan;
    const { rows } = await pool.query("SELECT count(*)::int AS n FROM planner.meal_plans");
    expect(rows[0].n).toBe(1);
  });

  it("edits, adds and removes items with recalculated totals", async () => {
    const item = plan.days[0]!.meals[0]!.items[0]!;
    const res = await app.inject({ method: "PATCH", url: `/v1/plans/items/${item.id}`, headers: auth, payload: { qty: item.qty * 2 } });
    const edited = res.json().plan.days[0].meals[0].items.find((i: { id: string }) => i.id === item.id);
    expect(edited.qty).toBe(item.qty * 2);
    expect(edited.totals.kcal).toBeGreaterThan(item.totals.kcal);

    const almonds = remoteFoods.find((f) => f.slug === "almonds")!;
    const add = await app.inject({ method: "POST", url: `/v1/plans/${plan.id}/items`, headers: auth, payload: { dayIndex: 0, slot: "snack", foodId: almonds.id, qty: 15 } });
    expect(add.statusCode).toBe(201);
    const added = add.json().plan.days[0].meals.find((m: { slot: string }) => m.slot === "snack").items.find((i: { slug: string }) => i.slug === "almonds");
    expect(added.totals.kcal).toBeCloseTo(87, 0);

    const del = await app.inject({ method: "DELETE", url: `/v1/plans/items/${added.id}`, headers: auth });
    expect(del.statusCode).toBe(200);
  });

  it("swaps a single meal", async () => {
    const before = plan.days[1]!.meals.find((m) => m.slot === "lunch")!;
    const res = await app.inject({ method: "POST", url: `/v1/plans/${plan.id}/swap`, headers: auth, payload: { dayIndex: 1, slot: "lunch" } });
    expect(res.statusCode).toBe(200);
    const after = res.json().plan.days[1].meals.find((m: { slot: string }) => m.slot === "lunch");
    expect(after.templateSlug).not.toBe((before as unknown as { templateSlug: string }).templateSlug);
    expect(after.items.length).toBeGreaterThan(0);
  });

  it("isolates users", async () => {
    const item = plan.days[0]!.meals[0]!.items[0]!;
    expect((await app.inject({ method: "PATCH", url: `/v1/plans/items/${item.id}`, headers: other, payload: { qty: 1 } })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: `/v1/plans?weekStart=${WEEK}`, headers: other })).json().plan).toBeNull();
    expect((await app.inject({ method: "POST", url: `/v1/plans/${plan.id}/swap`, headers: other, payload: { dayIndex: 1, slot: "lunch" } })).statusCode).toBe(404);
  });

  it("exports a valid Excel workbook with live formulas", async () => {
    const res = await app.inject({ method: "GET", url: `/v1/exports/plan.xlsx?weekStart=${WEEK}&name=Arjun`, headers: auth });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toMatch(/spreadsheetml/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.rawPayload as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["Week Summary", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]);
    const c = wb.getWorksheet("Week Summary")!.getCell("C6").value as { formula: string; result: number };
    expect(c.formula).toMatch(/'Monday'!K\d+/);
    expect(c.result).toBeGreaterThan(1000);
  });
});

describe("diary & today", () => {
  const date = addDays(WEEK, 1);

  it("logs plan items as eaten exactly once", async () => {
    const today = (await app.inject({ method: "GET", url: `/v1/today?date=${date}`, headers: auth })).json();
    const ids = today.meals[0].items.map((i: { id: string }) => i.id);
    const r1 = await app.inject({ method: "POST", url: "/v1/diary/from-plan", headers: auth, payload: { date, planItemIds: ids } });
    expect(r1.statusCode).toBe(201);
    const r2 = await app.inject({ method: "POST", url: "/v1/diary/from-plan", headers: auth, payload: { date, planItemIds: ids } });
    expect(r2.json().entries).toHaveLength(ids.length);
    const after = (await app.inject({ method: "GET", url: `/v1/today?date=${date}`, headers: auth })).json();
    expect(after.meals[0].items.every((i: { eatenEntryId: string | null }) => i.eatenEntryId)).toBe(true);
    expect(after.diary.totals.kcal).toBeGreaterThan(0);
  });

  it("rejects logging another day's plan items", async () => {
    const today = (await app.inject({ method: "GET", url: `/v1/today?date=${date}`, headers: auth })).json();
    const res = await app.inject({ method: "POST", url: "/v1/diary/from-plan", headers: auth, payload: { date: addDays(date, 1), planItemIds: [today.meals[1].items[0].id] } });
    expect(res.statusCode).toBe(400);
  });

  it("adds, edits and deletes manual entries and summarises ranges", async () => {
    const chai = remoteFoods.find((f) => f.slug === "masala_chai")!;
    const add = await app.inject({ method: "POST", url: "/v1/diary", headers: auth, payload: { date, slot: "snack", foodId: chai.id, qty: 120 } });
    expect(add.statusCode).toBe(201);
    const entry = add.json().entries.find((e: { slug: string }) => e.slug === "masala_chai");
    expect(entry.totals.kcal).toBe(72);
    const patched = await app.inject({ method: "PATCH", url: `/v1/diary/${entry.id}`, headers: auth, payload: { qty: 240 } });
    expect(patched.json().entries.find((e: { id: string }) => e.id === entry.id).totals.kcal).toBe(144);
    const sum = (await app.inject({ method: "GET", url: `/v1/diary/summary?from=${WEEK}&to=${addDays(WEEK, 6)}`, headers: auth })).json();
    expect(sum.days).toHaveLength(1);
    expect(sum.days[0].kcal).toBeGreaterThan(144);
    expect((await app.inject({ method: "DELETE", url: `/v1/diary/${entry.id}`, headers: other })).statusCode).toBe(404);
    expect((await app.inject({ method: "DELETE", url: `/v1/diary/${entry.id}`, headers: auth })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: `/v1/diary/summary?from=2026-01-01&to=2026-12-31`, headers: auth })).statusCode).toBe(400);
  });
});

describe("workouts", () => {
  it("generates, edits and tracks completion", async () => {
    const gen = await app.inject({ method: "POST", url: "/v1/workouts/generate", headers: auth });
    expect(gen.statusCode).toBe(200);
    const plan = gen.json().plan;
    expect(plan.days).toHaveLength(7);
    const monday = plan.days[0];
    expect(monday.kind).toBe("strength");
    const ex = monday.exercises[0];
    const patched = await app.inject({ method: "PATCH", url: `/v1/workouts/exercises/${ex.id}`, headers: auth, payload: { sets: 4, load: "14 kg" } });
    expect(patched.json().plan.days[0].exercises[0]).toMatchObject({ sets: 4, load: "14 kg" });
    const log = await app.inject({ method: "PUT", url: "/v1/workouts/log", headers: auth, payload: { date: WEEK, exerciseId: ex.id, completed: true } });
    expect(log.json().workout.exercises[0].done).toBe(true);
    const otherLog = await app.inject({ method: "PUT", url: "/v1/workouts/log", headers: other, payload: { date: WEEK, exerciseId: ex.id, completed: true } });
    expect(otherLog.statusCode).toBe(404);
    const today = (await app.inject({ method: "GET", url: `/v1/today?date=${WEEK}`, headers: auth })).json();
    expect(today.workout.exercises[0].done).toBe(true);
  });
});

describe("account data", () => {
  it("exports and erases everything for the user only", async () => {
    await app.inject({ method: "POST", url: "/v1/plans/generate", headers: other, payload: { weekStart: WEEK, seed: 1 } });
    const exp = (await app.inject({ method: "GET", url: "/v1/account/data", headers: auth })).json();
    expect(exp.mealPlans).toHaveLength(1);
    expect((await app.inject({ method: "DELETE", url: "/v1/account/data", headers: auth })).statusCode).toBe(204);
    expect((await app.inject({ method: "GET", url: `/v1/plans?weekStart=${WEEK}`, headers: auth })).json().plan).toBeNull();
    expect((await app.inject({ method: "GET", url: `/v1/plans?weekStart=${WEEK}`, headers: other })).json().plan).not.toBeNull();
  });

  it("supports a Jain user end to end", async () => {
    prefs = { dietType: "jain", zones: ["west"], mealsPerDay: 3, workoutSetting: "yoga_walk", workoutDays: 3 };
    const res = await app.inject({ method: "POST", url: "/v1/plans/generate", headers: auth, payload: { weekStart: WEEK, seed: 3 } });
    const items = res.json().plan.days.flatMap((d: { meals: { items: { slug: string }[] }[] }) => d.meals.flatMap((m) => m.items));
    const jainSlugs = new Set(FOODS.filter((f) => f.jainOk).map((f) => f.slug));
    for (const i of items) expect(jainSlugs.has(i.slug), i.slug).toBe(true);
  });
});
