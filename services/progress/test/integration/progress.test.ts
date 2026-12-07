import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { addDays, todayIn } from "@thalifit/core";
import { runMigrations, type DbPool } from "@thalifit/shared";
import { PROGRESS_SCHEMA, buildProgressApp, migrations, type ProfileClient } from "../../src/app.js";
import { freshSchema, signTestToken, testKeys } from "../../../../test-utils/index.js";

const keys = testKeys();
const synced: number[] = [];
const profile: ProfileClient = {
  syncWeight: async (_t, _r, w) => void synced.push(w),
  getProfile: async () => ({ heightCm: 178, targetWeightKg: 80, timezone: "Asia/Kolkata" }),
};
let app: FastifyInstance;
let pool: DbPool;
let auth: Record<string, string>;
let other: Record<string, string>;
const today = todayIn("Asia/Kolkata");

beforeAll(async () => {
  pool = await freshSchema(PROGRESS_SCHEMA);
  await runMigrations(pool, PROGRESS_SCHEMA, migrations);
  app = await buildProgressApp({
    config: { LOG_LEVEL: "silent", JWT_PUBLIC_KEY: keys.publicKeyPem, JWT_ISSUER: "thalifit-auth", JWT_AUDIENCE: "thalifit-api" },
    pool,
    profile,
  });
  auth = { authorization: `Bearer ${await signTestToken(keys.privateKeyPem)}` };
  other = { authorization: `Bearer ${await signTestToken(keys.privateKeyPem)}` };
});
afterAll(async () => {
  await app.close();
  await pool.end();
});

describe("body metrics", () => {
  it("upserts measurements and syncs only the latest weight to the profile", async () => {
    const d1 = addDays(today, -10);
    const r1 = await app.inject({ method: "PUT", url: `/v1/progress/metrics/${d1}`, headers: auth, payload: { weightKg: 97, waistCm: 104 } });
    expect(r1.statusCode).toBe(200);
    const r2 = await app.inject({ method: "PUT", url: `/v1/progress/metrics/${today}`, headers: auth, payload: { weightKg: 95.8 } });
    expect(r2.json().profileSynced).toBe(true);
    // Back-filling an older date must not overwrite the current profile weight.
    const r3 = await app.inject({ method: "PUT", url: `/v1/progress/metrics/${addDays(today, -20)}`, headers: auth, payload: { weightKg: 98 } });
    expect(r3.json().profileSynced).toBe(false);
    expect(synced).toEqual([97, 95.8]);
    // Partial update keeps other fields
    await app.inject({ method: "PUT", url: `/v1/progress/metrics/${d1}`, headers: auth, payload: { hipCm: 110 } });
    const list = await app.inject({ method: "GET", url: `/v1/progress/metrics?from=${addDays(today, -30)}&to=${today}`, headers: auth });
    expect(list.json().items.find((m: { date: string }) => m.date === d1)).toMatchObject({ weightKg: 97, waistCm: 104, hipCm: 110 });
  });

  it("validates input and refuses future dates", async () => {
    expect((await app.inject({ method: "PUT", url: `/v1/progress/metrics/${today}`, headers: auth, payload: {} })).statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: `/v1/progress/metrics/${today}`, headers: auth, payload: { weightKg: 900 } })).statusCode).toBe(400);
    expect((await app.inject({ method: "PUT", url: `/v1/progress/metrics/${addDays(today, 5)}`, headers: auth, payload: { weightKg: 90 } })).statusCode).toBe(400);
  });

  it("summarises trend, change, BMI and streak", async () => {
    await app.inject({ method: "PUT", url: `/v1/progress/checkins/${today}`, headers: auth, payload: { waterMl: 2500, steps: 9000 } });
    await app.inject({ method: "PUT", url: `/v1/progress/checkins/${addDays(today, -1)}`, headers: auth, payload: { waterMl: 3000 } });
    const s = (await app.inject({ method: "GET", url: `/v1/progress/summary?today=${today}`, headers: auth })).json();
    expect(s.latest.weightKg).toBe(95.8);
    expect(s.change7dKg).toBeCloseTo(-1.2, 1);
    expect(s.totalChangeKg).toBeCloseTo(-2.2, 1);
    expect(s.bmi).toBeCloseTo(30.2, 1);
    expect(s.streakDays).toBe(2);
    expect(s.targetWeightKg).toBe(80);
  });
});

describe("check-ins", () => {
  it("merges partial updates and habits", async () => {
    await app.inject({ method: "PUT", url: `/v1/progress/checkins/${today}`, headers: auth, payload: { habits: { noSugar: true } } });
    const r = await app.inject({ method: "PUT", url: `/v1/progress/checkins/${today}`, headers: auth, payload: { sleepHours: 7.5, habits: { stretch: true } } });
    expect(r.json().item).toMatchObject({ waterMl: 2500, steps: 9000, sleepHours: 7.5, habits: { noSugar: true, stretch: true } });
    expect((await app.inject({ method: "PUT", url: `/v1/progress/checkins/${today}`, headers: auth, payload: { habits: { hacker: true } } })).statusCode).toBe(400);
  });

  it("keeps users isolated and erases data on request", async () => {
    const list = await app.inject({ method: "GET", url: `/v1/progress/checkins?from=${addDays(today, -7)}&to=${today}`, headers: other });
    expect(list.json().items).toEqual([]);
    expect((await app.inject({ method: "DELETE", url: "/v1/account/data", headers: auth })).statusCode).toBe(204);
    const exp = (await app.inject({ method: "GET", url: "/v1/account/data", headers: auth })).json();
    expect(exp.bodyMetrics).toEqual([]);
    expect(exp.checkins).toEqual([]);
  });
});
