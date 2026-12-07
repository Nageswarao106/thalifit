#!/usr/bin/env node
/**
 * End-to-end API test: boots the real built services as separate processes against a
 * throwaway database and drives a complete user journey through the public gateway,
 * exactly as the browser does (cookies + CSRF header).
 *
 *   E2E_DATABASE_URL=postgres://... node scripts/e2e-api.mjs
 */
import { spawn } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import pg from "pg";

const DB = process.env.E2E_DATABASE_URL ?? "postgres://postgres@localhost:5432/thalifit_e2e";
const GW = "http://127.0.0.1:18080";
const { publicKey, privateKey } = generateKeyPairSync("ed25519");

// fresh database
{
  const admin = new pg.Client({ connectionString: DB.replace(/\/[^/]+$/, "/postgres") });
  await admin.connect();
  const name = new URL(DB).pathname.slice(1);
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${name}`);
  await admin.end();
}

const env = {
  ...process.env,
  NODE_ENV: "development",
  LOG_LEVEL: "info",
  DATABASE_URL: DB,
  JWT_PRIVATE_KEY: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  JWT_PUBLIC_KEY: publicKey.export({ type: "spki", format: "pem" }).toString(),
  OTP_PEPPER: randomBytes(24).toString("hex"),
  EMAIL_PROVIDER: "console",
  SMS_PROVIDER: "console",
  APP_URL: "http://localhost:3000",
  ALLOWED_ORIGINS: "http://localhost:3000",
  AUTH_URL: "http://127.0.0.1:14001",
  FOOD_URL: "http://127.0.0.1:14002",
  PLANNER_URL: "http://127.0.0.1:14003",
  PROGRESS_URL: "http://127.0.0.1:14004",
  AUTH_SERVICE_URL: "http://127.0.0.1:14001",
  FOOD_SERVICE_URL: "http://127.0.0.1:14002",
  TRUST_PROXY: "true",
};

const logs = [];
const children = [];
const services = [["auth", 14001], ["food", 14002], ["planner", 14003], ["progress", 14004], ["gateway", 18080]];
for (const [name, port] of services) {
  const child = spawn("node", [`services/${name}/dist/index.js`], { env: { ...env, PORT: String(port), HOST: "127.0.0.1" } });
  child.stdout.on("data", (d) => logs.push(...String(d).split("\n").filter(Boolean)));
  child.stderr.on("data", (d) => process.stderr.write(`[${name}] ${d}`));
  children.push(child);
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break;
    } catch {
      /* booting */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
}
const cleanup = () => children.forEach((c) => c.kill("SIGTERM"));
process.on("exit", cleanup);

// ── tiny browser-like client ────────────────────────────────────────────────
const jar = new Map();
async function api(method, path, body, { csrf = true, origin } = {}) {
  const headers = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (csrf) headers["x-requested-with"] = "thalifit";
  if (origin) headers.origin = origin;
  if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await fetch(`${GW}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const c of res.headers.getSetCookie()) {
    const [pair] = c.split(";");
    const [k, ...v] = pair.split("=");
    if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(c)) jar.delete(k);
    else jar.set(k, v.join("="));
  }
  const ct = res.headers.get("content-type") ?? "";
  const data = ct.includes("json") ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data, headers: res.headers };
}
const waitLog = async (re) => {
  for (let i = 0; i < 50; i++) {
    const hit = [...logs].reverse().find((l) => re.test(l));
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`log line not found: ${re}`);
};

let step = 0;
const ok = (msg) => console.log(`  ✓ ${String(++step).padStart(2)} ${msg}`);
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

try {
  console.log("\nThaliFit E2E — full user journey through the gateway\n");

  assert.equal((await api("GET", "/v1/foods/search?q=dal")).status, 401);
  ok("protected routes reject anonymous users at the edge");

  assert.equal((await api("GET", "/v1/catalog/planning")).status, 404);
  ok("internal-only service routes are not exposed");

  const noCsrf = await api("POST", "/v1/auth/login", { email: "a@b.in", password: "x" }, { csrf: false });
  assert.equal(noCsrf.status, 403);
  const evil = await api("POST", "/v1/auth/login", { email: "a@b.in", password: "x" }, { origin: "https://evil.example" });
  assert.equal(evil.status, 403);
  ok("CSRF header and Origin allow-list enforced on state-changing requests");

  const cfg = await api("GET", "/v1/auth/config");
  assert.equal(cfg.data.phoneOtpEnabled, true);
  ok("public auth config available");

  const signup = await api("POST", "/v1/auth/signup", { name: "Ananya", email: "ananya@example.com", password: "Poha-Jalebi-2026", acceptTerms: true, ageConfirmed18: true });
  assert.equal(signup.status, 202);
  const mailLine = await waitLog(/ananya@example.com.*\[dev email\]/);
  const token = decodeURIComponent(/token=([^\s"\\&]+)/.exec(mailLine)[1]);
  ok("email signup sends a verification link");

  const verify = await api("POST", "/v1/auth/verify-email", { token });
  assert.equal(verify.status, 200);
  assert.ok(jar.get("tf_at") && jar.get("tf_rt") && jar.get("tf_li"));
  ok("verifying email signs the user in with httpOnly cookies");

  const me = await api("GET", "/v1/auth/me");
  assert.equal(me.data.user.onboarded, false);
  ok("session cookie is converted to a bearer token by the gateway");

  const profile = await api("PUT", "/v1/profile", {
    sex: "female",
    dateOfBirth: "1994-08-20",
    heightCm: 160,
    weightKg: 72,
    targetWeightKg: 62,
    activity: "light",
    goal: "lose",
    pace: "moderate",
    preferences: { dietType: "vegetarian", zones: ["south"], cuisines: ["tamil"], fastingDays: [1], conditions: ["pcos"], workoutSetting: "home", experience: "beginner", workoutDays: 3, allergies: ["peanut"] },
    healthConsent: true,
  });
  assert.equal(profile.status, 200, JSON.stringify(profile.data));
  assert.ok(profile.data.targets.warnings.includes("DIABETES_CARB_CAP"));
  ok(`profile saved → ${profile.data.targets.calories} kcal, ${profile.data.targets.protein} g protein, ${profile.data.targets.fiber} g fibre`);

  const plan = await api("POST", "/v1/plans/generate", {});
  assert.equal(plan.status, 200, JSON.stringify(plan.data));
  const days = plan.data.plan.days;
  assert.equal(days.length, 7);
  const allItems = days.flatMap((d) => d.meals.flatMap((m) => m.items));
  const lookup = await api("POST", "/v1/foods/search?q=peanut&limit=50");
  assert.equal(lookup.status, 404); // search is GET only
  const peanutSlugs = new Set((await api("GET", "/v1/foods/search?q=peanut&limit=50")).data.items.filter((f) => f.allergens.includes("peanut")).map((f) => f.slug));
  assert.ok(allItems.every((i) => !peanutSlugs.has(i.slug)), "peanut allergen leaked into plan");
  ok(`7-day South-Indian vegetarian plan generated via planner → auth + food (${allItems.length} items, peanut-free)`);

  const work = await api("POST", "/v1/workouts/generate");
  assert.equal(work.status, 200);
  ok(`home workout plan generated (${work.data.plan.days.filter((d) => d.kind === "strength").length} strength days)`);

  const t1 = await api("GET", `/v1/today?date=${today}`);
  assert.equal(t1.status, 200);
  const first = t1.data.meals[0];
  const log = await api("POST", "/v1/diary/from-plan", { date: today, planItemIds: first.items.map((i) => i.id) });
  assert.equal(log.status, 201);
  const t2 = await api("GET", `/v1/today?date=${today}`);
  assert.ok(t2.data.diary.totals.kcal > 0);
  ok(`marked ${first.slot} as eaten → ${t2.data.diary.totals.kcal} kcal logged today`);

  const idli = (await api("GET", "/v1/foods/search?q=idli")).data.items[0];
  const manual = await api("POST", "/v1/diary", { date: today, slot: "snack", foodId: idli.id, qty: 2 });
  assert.equal(manual.status, 201);
  ok("manual diary entry added from food search");

  const w = await api("PUT", `/v1/progress/metrics/${today}`, { weightKg: 71.4, waistCm: 88 });
  assert.equal(w.data.profileSynced, true);
  const prof2 = await api("GET", "/v1/profile");
  assert.equal(prof2.data.profile.weightKg, 71.4);
  ok("weigh-in recorded and synced to profile (progress → auth)");

  await api("PUT", `/v1/progress/checkins/${today}`, { waterMl: 2250, steps: 7400, habits: { noSugar: true } });
  const summary = await api("GET", `/v1/progress/summary?today=${today}`);
  assert.equal(summary.data.streakDays, 1);
  ok(`progress summary: BMI ${summary.data.bmi}, streak ${summary.data.streakDays} day`);

  const xlsx = await api("GET", "/v1/exports/plan.xlsx");
  assert.equal(xlsx.status, 200);
  assert.ok(xlsx.data.byteLength > 5000);
  ok(`Excel export downloaded (${Math.round(xlsx.data.byteLength / 1024)} KB)`);

  const refreshBefore = jar.get("tf_rt");
  const refresh = await api("POST", "/v1/auth/refresh");
  assert.equal(refresh.status, 200);
  assert.notEqual(jar.get("tf_rt"), refreshBefore);
  ok("refresh token rotated through the gateway");

  const exp = await api("GET", "/v1/account/export");
  assert.equal(exp.status, 200);
  assert.ok(exp.data.planner.diary.length >= 2 && exp.data.progress.bodyMetrics.length === 1 && exp.data.account.profile);
  ok("DPDP data export aggregates all four services");

  // phone OTP user
  jar.clear();
  assert.equal((await api("POST", "/v1/auth/otp/request", { phone: "+91 99887 76655" })).status, 202);
  const otpLine = await waitLog(/\[dev sms\] OTP/);
  const code = JSON.parse(otpLine).code;
  const otp = await api("POST", "/v1/auth/otp/verify", { phone: "9988776655", code, acceptTerms: true, ageConfirmed18: true, name: "Ravi" });
  assert.equal(otp.status, 200);
  ok("phone OTP sign-up works (+91 numbers normalised)");
  await api("POST", "/v1/auth/logout");
  assert.equal((await api("GET", "/v1/auth/me")).status, 401);
  ok("logout clears the session");

  // log back in as Ananya and delete the account
  const login = await api("POST", "/v1/auth/login", { email: "ananya@example.com", password: "Poha-Jalebi-2026" });
  assert.equal(login.status, 200);
  assert.equal((await api("DELETE", "/v1/account", { confirm: "nope" })).status, 400);
  const del = await api("DELETE", "/v1/account", { confirm: "DELETE" });
  assert.equal(del.status, 204);
  assert.equal((await api("POST", "/v1/auth/login", { email: "ananya@example.com", password: "Poha-Jalebi-2026" })).status, 401);
  const db = new pg.Client({ connectionString: DB });
  await db.connect();
  const left = await db.query(`SELECT
      (SELECT count(*) FROM planner.diary_entries) + (SELECT count(*) FROM planner.meal_plans)
    + (SELECT count(*) FROM progress.body_metrics) + (SELECT count(*) FROM progress.daily_checkins) AS n`);
  await db.end();
  assert.equal(Number(left.rows[0].n), 0);
  ok("account deletion erases data in every service (no orphans)");

  const ready = await fetch(`${GW}/readyz`);
  assert.equal(ready.status, 200);
  ok("gateway readiness reports all upstreams healthy");

  console.log(`\nAll ${step} end-to-end checks passed.\n`);
  cleanup();
  process.exit(0);
} catch (err) {
  console.error("\nE2E FAILED:", err);
  console.error(logs.slice(-30).join("\n"));
  cleanup();
  process.exit(1);
}
