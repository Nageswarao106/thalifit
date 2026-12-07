import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { runMigrations, type DbPool } from "@thalifit/shared";
import { buildAuthApp } from "../../src/app.js";
import { loadAuthConfig } from "../../src/config.js";
import { MemoryMailer, MemorySms } from "../../src/messaging.js";
import { AUTH_SCHEMA, migrations } from "../../src/migrations.js";
import type { GoogleVerifier } from "../../src/google.js";
import { cookieJar, freshSchema, testKeys, TEST_DATABASE_URL } from "../../../../test-utils/index.js";

let app: FastifyInstance;
let pool: DbPool;
const mailer = new MemoryMailer();
const sms = new MemorySms();
const keys = testKeys();
const google: GoogleVerifier = async (idToken) => {
  if (idToken.startsWith("bad")) throw Object.assign(new Error("bad"), { statusCode: 401 });
  return { sub: "g-123", email: "priya@gmail.com", emailVerified: true, name: "Priya" };
};

const config = loadAuthConfig({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: TEST_DATABASE_URL,
  JWT_PRIVATE_KEY: keys.privateKeyPem,
  JWT_PUBLIC_KEY: keys.publicKeyPem,
  OTP_PEPPER: "test-pepper-0123456789",
  EMAIL_PROVIDER: "memory",
  SMS_PROVIDER: "memory",
  GOOGLE_CLIENT_ID: "test-client.apps.googleusercontent.com",
  APP_URL: "http://localhost:3000",
  RATE_LIMIT_SCALE: "10",
});

beforeAll(async () => {
  pool = await freshSchema(AUTH_SCHEMA);
  await runMigrations(pool, AUTH_SCHEMA, migrations);
  app = await buildAuthApp({ config, pool, mailer, sms, google });
});
afterAll(async () => {
  await app.close();
  await pool.end();
});
beforeEach(() => {
  mailer.sent.length = 0;
  sms.sent.length = 0;
});

const tokenFrom = (text: string) => decodeURIComponent(/token=([^\s&"]+)/.exec(text)![1]!);
const bearer = (jar: ReturnType<typeof cookieJar>) => ({ authorization: `Bearer ${jar.get("tf_at")}` });

async function signupAndVerify(email: string, password = "Sabzi-Roti-2026") {
  await app.inject({ method: "POST", url: "/v1/auth/signup", payload: { name: "Arjun", email, password, acceptTerms: true, ageConfirmed18: true } });
  const jar = cookieJar();
  const token = tokenFrom(mailer.sent.at(-1)!.text);
  const res = await app.inject({ method: "POST", url: "/v1/auth/verify-email", payload: { token } });
  jar.absorb(res.headers["set-cookie"]);
  return { jar, res };
}

describe("email signup & login", () => {
  it("rejects weak passwords and missing consent", async () => {
    const weak = await app.inject({ method: "POST", url: "/v1/auth/signup", payload: { name: "A", email: "a@b.in", password: "short", acceptTerms: true, ageConfirmed18: true } });
    expect(weak.statusCode).toBe(400);
    expect(weak.json().error.code).toBe("VALIDATION_ERROR");
    const noConsent = await app.inject({ method: "POST", url: "/v1/auth/signup", payload: { name: "A", email: "a@b.in", password: "GoodPass-123" } });
    expect(noConsent.statusCode).toBe(400);
  });

  it("requires email verification before password login", async () => {
    await app.inject({ method: "POST", url: "/v1/auth/signup", payload: { name: "Meera", email: "Meera@Example.com", password: "Rajma-Chawal-77", acceptTerms: true, ageConfirmed18: true } });
    expect(mailer.sent[0]!.to).toBe("meera@example.com");
    const login = await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "meera@example.com", password: "Rajma-Chawal-77" } });
    expect(login.statusCode).toBe(403);
    expect(login.json().error.code).toBe("EMAIL_NOT_VERIFIED");

    const verify = await app.inject({ method: "POST", url: "/v1/auth/verify-email", payload: { token: tokenFrom(mailer.sent[0]!.text) } });
    expect(verify.statusCode).toBe(200);
    expect(verify.json().user.emailVerified).toBe(true);

    const again = await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "meera@example.com", password: "Rajma-Chawal-77" } });
    expect(again.statusCode).toBe(200);
    const cookies = String(again.headers["set-cookie"]);
    expect(cookies).toMatch(/tf_at=.*HttpOnly/);
    expect(cookies).toMatch(/tf_rt=.*Path=\/api\/v1\/auth.*HttpOnly.*SameSite=Strict/);
  });

  it("verification links are single use", async () => {
    await app.inject({ method: "POST", url: "/v1/auth/signup", payload: { name: "X", email: "once@example.com", password: "Idli-Sambar-99", acceptTerms: true, ageConfirmed18: true } });
    const token = tokenFrom(mailer.sent[0]!.text);
    expect((await app.inject({ method: "POST", url: "/v1/auth/verify-email", payload: { token } })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/v1/auth/verify-email", payload: { token } })).statusCode).toBe(400);
  });

  it("does not reveal whether an email is registered", async () => {
    await signupAndVerify("taken@example.com");
    mailer.sent.length = 0;
    const res = await app.inject({ method: "POST", url: "/v1/auth/signup", payload: { name: "Y", email: "taken@example.com", password: "Another-Pass-1", acceptTerms: true, ageConfirmed18: true } });
    expect(res.statusCode).toBe(202);
    expect(mailer.sent[0]!.subject).toMatch(/tried to sign up/);
    const unknown = await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "nobody@example.com", password: "whatever-123" } });
    const wrong = await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "taken@example.com", password: "whatever-123" } });
    expect(unknown.statusCode).toBe(401);
    expect(wrong.statusCode).toBe(401);
    expect(unknown.json().error.message).toBe(wrong.json().error.message);
  });

  it("locks the account after 5 failed attempts", async () => {
    await signupAndVerify("lock@example.com");
    for (let i = 0; i < 5; i++) {
      await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "lock@example.com", password: "wrong-password-1" } });
    }
    const res = await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "lock@example.com", password: "Sabzi-Roti-2026" } });
    expect(res.statusCode).toBe(423);
  });
});

describe("email delivery failures", () => {
  it("returns a clear retryable error, and a retry sends a fresh verification link", async () => {
    mailer.failing = true;
    const payload = { name: "Nageswara", email: "retry@example.com", password: "Pesarattu-2026", acceptTerms: true, ageConfirmed18: true };
    const first = await app.inject({ method: "POST", url: "/v1/auth/signup", payload });
    mailer.failing = false;
    expect(first.statusCode).toBe(503);
    expect(first.json().error.code).toBe("EMAIL_UNAVAILABLE");
    expect(mailer.sent).toHaveLength(0);

    const retry = await app.inject({ method: "POST", url: "/v1/auth/signup", payload });
    expect(retry.statusCode).toBe(202);
    expect(mailer.sent[0]!.subject).toMatch(/Verify/);
    const verify = await app.inject({ method: "POST", url: "/v1/auth/verify-email", payload: { token: tokenFrom(mailer.sent[0]!.text) } });
    expect(verify.statusCode).toBe(200);
    const login = await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: payload.email, password: payload.password } });
    expect(login.statusCode).toBe(200);
  });
});

describe("sessions", () => {
  it("rotates refresh tokens and detects reuse", async () => {
    const { jar } = await signupAndVerify("rotate@example.com");
    const firstRefresh = jar.get("tf_rt")!;
    const r1 = await app.inject({ method: "POST", url: "/v1/auth/refresh", headers: { cookie: jar.header() } });
    expect(r1.statusCode).toBe(200);
    jar.absorb(r1.headers["set-cookie"]);
    expect(jar.get("tf_rt")).not.toBe(firstRefresh);

    // Replaying the old token inside the grace window is treated as a benign race.
    const race = await app.inject({ method: "POST", url: "/v1/auth/refresh", headers: { cookie: `tf_rt=${firstRefresh}` } });
    expect(race.statusCode).toBe(409);

    // After the grace window, replay = theft → session revoked.
    await pool.query("UPDATE auth.sessions SET rotated_at = now() - interval '5 minutes'");
    const reuse = await app.inject({ method: "POST", url: "/v1/auth/refresh", headers: { cookie: `tf_rt=${firstRefresh}` } });
    expect(reuse.statusCode).toBe(401);
    const current = await app.inject({ method: "POST", url: "/v1/auth/refresh", headers: { cookie: jar.header() } });
    expect(current.statusCode).toBe(401);
  });

  it("me requires a live session; logout revokes it", async () => {
    const { jar } = await signupAndVerify("me@example.com");
    const me = await app.inject({ method: "GET", url: "/v1/auth/me", headers: bearer(jar) });
    expect(me.statusCode).toBe(200);
    expect(me.json().user.onboarded).toBe(false);
    await app.inject({ method: "POST", url: "/v1/auth/logout", headers: { cookie: jar.header() } });
    const after = await app.inject({ method: "GET", url: "/v1/auth/me", headers: bearer(jar) });
    expect(after.statusCode).toBe(401);
  });

  it("rejects forged and missing tokens", async () => {
    expect((await app.inject({ method: "GET", url: "/v1/auth/me" })).statusCode).toBe(401);
    const forged = await app.inject({ method: "GET", url: "/v1/auth/me", headers: { authorization: "Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0." } });
    expect(forged.statusCode).toBe(401);
  });
});

describe("password reset", () => {
  it("resets the password and revokes all sessions", async () => {
    const { jar } = await signupAndVerify("reset@example.com");
    mailer.sent.length = 0;
    expect((await app.inject({ method: "POST", url: "/v1/auth/password/forgot", payload: { email: "reset@example.com" } })).statusCode).toBe(202);
    const token = tokenFrom(mailer.sent[0]!.text);
    const res = await app.inject({ method: "POST", url: "/v1/auth/password/reset", payload: { token, password: "Brand-New-Pass-9" } });
    expect(res.statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/v1/auth/me", headers: bearer(jar) })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/v1/auth/login", payload: { email: "reset@example.com", password: "Brand-New-Pass-9" } })).statusCode).toBe(200);
  });
});

describe("phone OTP", () => {
  it("signs up a new Indian number with consent and logs in again", async () => {
    const req = await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone: "098765 43210" } });
    expect(req.statusCode).toBe(202);
    expect(sms.sent[0]!.phone).toBe("+919876543210");
    const noConsent = await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone: "9876543210", code: sms.sent[0]!.code } });
    expect(noConsent.json().error.code).toBe("CONSENT_REQUIRED");
    await pool.query("UPDATE auth.otp_codes SET created_at = now() - interval '2 minutes'");
    await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone: "+91 98765 43210" } });
    const ok = await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone: "9876543210", code: sms.sent.at(-1)!.code, acceptTerms: true, ageConfirmed18: true, name: "Ravi" } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.phoneVerified).toBe(true);
  });

  it("enforces cooldown, attempt limits and rejects invalid numbers", async () => {
    expect((await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone: "12345" } })).statusCode).toBe(400);
    await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone: "9123456789" } });
    const again = await app.inject({ method: "POST", url: "/v1/auth/otp/request", payload: { phone: "9123456789" } });
    expect(again.json().error.code).toBe("OTP_COOLDOWN");
    const real = sms.sent[0]!.code;
    const wrong = real === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) {
      const r = await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone: "9123456789", code: wrong } });
      expect(r.statusCode).toBe(400);
    }
    // Even the right code fails once the attempt budget is exhausted.
    const late = await app.inject({ method: "POST", url: "/v1/auth/otp/verify", payload: { phone: "9123456789", code: real, acceptTerms: true, ageConfirmed18: true } });
    expect(late.statusCode).toBe(400);
  });
});

describe("rate limiting", () => {
  it("throttles credential endpoints per IP", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 40; i++) {
      const r = await app.inject({ method: "POST", url: "/v1/auth/password/forgot", payload: { email: "x@example.com" }, remoteAddress: "10.9.9.9" });
      codes.push(r.statusCode);
    }
    expect(codes).toContain(429);
  });
});

describe("Google sign-in", () => {
  it("creates or links an account", async () => {
    const res = await app.inject({ method: "POST", url: "/v1/auth/google", payload: { idToken: "x".repeat(200), acceptTerms: true, ageConfirmed18: true } });
    expect(res.statusCode).toBe(200);
    expect(res.json().user.googleLinked).toBe(true);
    const again = await app.inject({ method: "POST", url: "/v1/auth/google", payload: { idToken: "y".repeat(200) } });
    expect(again.json().user.id).toBe(res.json().user.id);
  });
});

describe("profile & targets", () => {
  const profile = {
    name: "Arjun",
    sex: "male",
    dateOfBirth: "1996-03-14",
    heightCm: 178,
    weightKg: 97,
    activity: "moderate",
    goal: "lose",
    pace: "moderate",
    preferences: { dietType: "eggetarian", zones: ["north"], fastingDays: [1], workoutDays: 5, workoutSetting: "gym" },
  };

  it("validates, saves and computes targets", async () => {
    const { jar } = await signupAndVerify("profile@example.com");
    const empty = await app.inject({ method: "GET", url: "/v1/profile", headers: bearer(jar) });
    expect(empty.json().profile).toBeNull();

    const minor = await app.inject({ method: "PUT", url: "/v1/profile", headers: bearer(jar), payload: { ...profile, dateOfBirth: "2012-01-01" } });
    expect(minor.json().error.code).toBe("AGE_RESTRICTED");

    const health = await app.inject({ method: "PUT", url: "/v1/profile", headers: bearer(jar), payload: { ...profile, preferences: { ...profile.preferences, conditions: ["diabetes"] } } });
    expect(health.json().error.code).toBe("HEALTH_CONSENT_REQUIRED");

    const saved = await app.inject({ method: "PUT", url: "/v1/profile", headers: bearer(jar), payload: profile });
    expect(saved.statusCode).toBe(200);
    const t = saved.json().targets;
    expect(t.calories).toBeGreaterThan(2000);
    expect(t.protein).toBeGreaterThan(120);
    expect(saved.json().profile.preferences.mealsPerDay).toBe(4);

    const override = await app.inject({ method: "PUT", url: "/v1/profile", headers: bearer(jar), payload: { ...profile, targetOverrides: { calories: 1850, protein: 125, fiber: 35 } } });
    expect(override.json().targets).toMatchObject({ calories: 1850, protein: 125, fiber: 35 });
    expect(override.json().targets.overridden).toEqual(["calories", "protein", "fiber"]);

    const w = await app.inject({ method: "PATCH", url: "/v1/profile/weight", headers: bearer(jar), payload: { weightKg: 95.5 } });
    expect(w.statusCode).toBe(200);

    const me = await app.inject({ method: "GET", url: "/v1/auth/me", headers: bearer(jar) });
    expect(me.json().user.onboarded).toBe(true);
  });

  it("exports and deletes account data", async () => {
    const { jar } = await signupAndVerify("bye@example.com");
    const exp = await app.inject({ method: "GET", url: "/v1/account/export", headers: bearer(jar) });
    expect(exp.statusCode).toBe(200);
    expect(JSON.stringify(exp.json())).not.toMatch(/password_hash|refresh_hash/);
    expect((await app.inject({ method: "DELETE", url: "/v1/account", headers: bearer(jar), payload: {} })).statusCode).toBe(400);
    expect((await app.inject({ method: "DELETE", url: "/v1/account", headers: bearer(jar), payload: { confirm: "DELETE" } })).statusCode).toBe(204);
    const { rows } = await pool.query("SELECT 1 FROM auth.users WHERE email = 'bye@example.com'");
    expect(rows).toHaveLength(0);
  });
});
