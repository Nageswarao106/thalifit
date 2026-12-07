import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  AppError,
  badRequest,
  conflict,
  currentUser,
  forbidden,
  idParams,
  maskIdentifier,
  tooManyRequests,
  unauthorized,
  withTransaction,
  type DbClient,
} from "@thalifit/shared";
import type { AuthContext } from "./app.js";
import { COOKIE } from "./app.js";
import {
  burnPasswordCheck,
  generateOtp,
  hashPassword,
  newId,
  newRefreshToken,
  otpHash,
  parseRefreshToken,
  randomToken,
  safeEqualHex,
  sha256,
  verifyPassword,
} from "./crypto.js";
import { emails } from "./messaging.js";
import { repo, type UserRow } from "./repo.js";
import {
  changePasswordBody,
  emailOnlyBody,
  googleBody,
  loginBody,
  otpRequestBody,
  otpVerifyBody,
  resetBody,
  signupBody,
  tokenBody,
} from "./schemas.js";

const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;
const OTP_TTL_MIN = 5;
const OTP_MAX_ATTEMPTS = 5;
const OTP_COOLDOWN_SEC = 60;
const OTP_MAX_PER_HOUR = 5;
const REFRESH_RACE_GRACE_SEC = 30;


export function userDto(u: UserRow, onboarded: boolean) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    emailVerified: u.email_verified_at !== null,
    phone: u.phone,
    phoneVerified: u.phone_verified_at !== null,
    hasPassword: u.password_hash !== null,
    googleLinked: u.google_sub !== null,
    locale: u.locale,
    onboarded,
    createdAt: u.created_at,
  };
}

export async function authRoutes(app: FastifyInstance, ctx: AuthContext) {
  const { pool, config } = ctx;
  /** Per-route limits for credential endpoints (per client IP). */
  const strict = (max: number) => ({ config: { rateLimit: { max: Math.ceil(max * config.RATE_LIMIT_SCALE), timeWindow: "1 minute" } } });

  async function issueSession(req: FastifyRequest, reply: FastifyReply, user: UserRow, event: string, db: DbClient | typeof pool = pool) {
    if (user.status !== "active") throw forbidden("This account is disabled. Contact support.");
    const sessionId = newId();
    const refresh = newRefreshToken(sessionId);
    const r = ctx.reqCtx(req);
    await db.query(
      `INSERT INTO auth.sessions (id, user_id, refresh_hash, user_agent, ip, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6))`,
      [sessionId, user.id, refresh.hash, r.ua.slice(0, 300), r.ip, config.REFRESH_TOKEN_TTL_DAYS],
    );
    await db.query("UPDATE auth.users SET last_login_at = now(), failed_login_count = 0, locked_until = NULL WHERE id = $1", [user.id]);
    await repo.audit(db, user.id, event, r);
    const access = await ctx.signer.sign(user.id, sessionId);
    ctx.setSessionCookies(reply, access, refresh.token);
    const profile = await repo.profile(db, user.id);
    return { user: userDto(user, !!profile) };
  }

  async function createVerificationToken(db: DbClient | typeof pool, userId: string, purpose: "email_verify" | "password_reset", ttlMinutes: number) {
    const token = randomToken(32);
    await db.query(
      `INSERT INTO auth.verification_tokens (id, user_id, purpose, token_hash, expires_at) VALUES ($1, $2, $3, $4, now() + make_interval(mins => $5))`,
      [newId(), userId, purpose, sha256(token), ttlMinutes],
    );
    return token;
  }

  /** Deliver an email or fail with a clear, retryable error (never a generic 500). */
  async function sendMail(req: FastifyRequest, msg: Parameters<typeof ctx.mailer.send>[0]) {
    try {
      await ctx.mailer.send(msg);
    } catch (err) {
      req.log.error({ err, to: maskIdentifier(msg.to) }, "email delivery failed");
      throw new AppError(503, "EMAIL_UNAVAILABLE", "We couldn't send the email just now. Please try again in a few minutes.");
    }
  }

  function requireConsentForNewUser(body: { acceptTerms?: boolean; ageConfirmed18?: boolean }) {
    if (body.acceptTerms !== true || body.ageConfirmed18 !== true) {
      throw new AppError(400, "CONSENT_REQUIRED", "Please confirm you are 18+ and accept the Terms and Privacy Policy to create an account.");
    }
  }

  // ── Public configuration for the web client ────────────────────────────────
  app.get("/config", async () => ({
    googleClientId: ctx.google ? config.GOOGLE_CLIENT_ID : null,
    phoneOtpEnabled: ctx.sms !== null,
    termsVersion: config.TERMS_VERSION,
  }));

  // ── Email + password ───────────────────────────────────────────────────────
  app.post("/signup", strict(5), async (req, reply) => {
    const body = signupBody.parse(req.body);
    const r = ctx.reqCtx(req);
    const existing = await repo.userByEmail(pool, body.email);
    if (existing) {
      // Same response either way so the endpoint never reveals whether an email is registered.
      if (!existing.email_verified_at && existing.password_hash) {
        // Earlier sign-up whose verification email never arrived: send a fresh link.
        const token = await createVerificationToken(pool, existing.id, "email_verify", 24 * 60);
        await sendMail(req, emails.verify(body.email, existing.name, `${config.APP_URL}/verify-email?token=${encodeURIComponent(token)}`));
      } else {
        await sendMail(req, emails.alreadyRegistered(body.email, `${config.APP_URL}/login`));
      }
      return reply.status(202).send({ status: "verification_sent" });
    }
    const passwordHash = await hashPassword(body.password);
    const token = await withTransaction(pool, async (db) => {
      const id = newId();
      await db.query(
        `INSERT INTO auth.users (id, email, password_hash, name, locale, terms_version, terms_accepted_at)
         VALUES ($1, $2, $3, $4, $5, $6, now())`,
        [id, body.email, passwordHash, body.name, body.locale, config.TERMS_VERSION],
      );
      await repo.audit(db, id, "signup", r, { method: "email" });
      return { id, token: await createVerificationToken(db, id, "email_verify", 24 * 60) };
    }).catch((err: { code?: string }) => {
      if (err.code === "23505") return null; // concurrent signup with same email
      throw err;
    });
    if (token) {
      const link = `${config.APP_URL}/verify-email?token=${encodeURIComponent(token.token)}`;
      await sendMail(req, emails.verify(body.email, body.name, link));
    }
    return reply.status(202).send({ status: "verification_sent" });
  });

  app.post("/verify-email", strict(10), async (req, reply) => {
    const { token } = tokenBody.parse(req.body);
    const user = await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ id: string; user_id: string }>(
        `UPDATE auth.verification_tokens SET used_at = now()
         WHERE token_hash = $1 AND purpose = 'email_verify' AND used_at IS NULL AND expires_at > now()
         RETURNING id, user_id`,
        [sha256(token)],
      );
      const row = rows[0];
      if (!row) throw badRequest("This verification link is invalid or has expired. Request a new one.");
      await db.query("UPDATE auth.users SET email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1", [row.user_id]);
      await repo.audit(db, row.user_id, "email_verified", ctx.reqCtx(req));
      return (await repo.userById(db, row.user_id))!;
    });
    // Verifying proves control of the inbox, so sign the user straight in.
    return reply.send(await issueSession(req, reply, user, "login_success"));
  });

  app.post("/resend-verification", strict(3), async (req, reply) => {
    const { email } = emailOnlyBody.parse(req.body);
    const user = await repo.userByEmail(pool, email);
    if (user && !user.email_verified_at) {
      const token = await createVerificationToken(pool, user.id, "email_verify", 24 * 60);
      await sendMail(req, emails.verify(email, user.name, `${config.APP_URL}/verify-email?token=${encodeURIComponent(token)}`));
    }
    return reply.status(202).send({ status: "verification_sent" });
  });

  app.post("/login", strict(10), async (req, reply) => {
    const body = loginBody.parse(req.body);
    const r = ctx.reqCtx(req);
    const user = await repo.userByEmail(pool, body.email);
    const generic = unauthorized("Incorrect email or password.");
    if (!user || !user.password_hash) {
      await burnPasswordCheck(body.password);
      req.log.info({ email: maskIdentifier(body.email) }, "login for unknown account");
      throw generic;
    }
    if (user.locked_until && user.locked_until > new Date()) {
      throw new AppError(423, "ACCOUNT_LOCKED", "Too many failed attempts. Try again in a few minutes or reset your password.");
    }
    if (!(await verifyPassword(user.password_hash, body.password))) {
      const { rows } = await pool.query<{ failed_login_count: number }>(
        `UPDATE auth.users SET failed_login_count = failed_login_count + 1,
           locked_until = CASE WHEN failed_login_count + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE locked_until END
         WHERE id = $1 RETURNING failed_login_count`,
        [user.id, MAX_FAILED_LOGINS, LOCK_MINUTES],
      );
      await repo.audit(pool, user.id, (rows[0]?.failed_login_count ?? 0) >= MAX_FAILED_LOGINS ? "account_locked" : "login_failed", r);
      throw generic;
    }
    if (!user.email_verified_at) {
      throw new AppError(403, "EMAIL_NOT_VERIFIED", "Please verify your email first. We can resend the link.");
    }
    return reply.send(await issueSession(req, reply, user, "login_success"));
  });

  // ── Google ────────────────────────────────────────────────────────────────
  app.post("/google", strict(10), async (req, reply) => {
    if (!ctx.google) throw new AppError(404, "NOT_ENABLED", "Google sign-in is not enabled.");
    const body = googleBody.parse(req.body);
    const g = await ctx.google(body.idToken);
    if (!g.emailVerified) throw unauthorized("Your Google email is not verified.");
    const r = ctx.reqCtx(req);
    const user = await withTransaction(pool, async (db) => {
      let u = await repo.userByGoogleSub(db, g.sub);
      if (u) return u;
      u = await repo.userByEmail(db, g.email);
      if (u) {
        // Google has verified the address, so linking is safe.
        await db.query(
          "UPDATE auth.users SET google_sub = $1, email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $2",
          [g.sub, u.id],
        );
        await repo.audit(db, u.id, "google_linked", r);
        return (await repo.userById(db, u.id))!;
      }
      requireConsentForNewUser(body);
      const id = newId();
      await db.query(
        `INSERT INTO auth.users (id, email, email_verified_at, google_sub, name, terms_version, terms_accepted_at)
         VALUES ($1, $2, now(), $3, $4, $5, now())`,
        [id, g.email, g.sub, body.name ?? g.name, config.TERMS_VERSION],
      );
      await repo.audit(db, id, "signup", r, { method: "google" });
      return (await repo.userById(db, id))!;
    });
    return reply.send(await issueSession(req, reply, user, "login_google"));
  });

  // ── Phone OTP ─────────────────────────────────────────────────────────────
  app.post("/otp/request", strict(5), async (req, reply) => {
    if (!ctx.sms) throw new AppError(404, "NOT_ENABLED", "Phone sign-in is not enabled.");
    const { phone } = otpRequestBody.parse(req.body);
    const { rows } = await pool.query<{ last: Date | null; n: string }>(
      `SELECT max(created_at) AS last, count(*) AS n FROM auth.otp_codes WHERE phone = $1 AND created_at > now() - interval '1 hour'`,
      [phone],
    );
    const last = rows[0]?.last;
    if (last && Date.now() - last.getTime() < OTP_COOLDOWN_SEC * 1000) {
      const wait = Math.ceil(OTP_COOLDOWN_SEC - (Date.now() - last.getTime()) / 1000);
      throw new AppError(429, "OTP_COOLDOWN", `Please wait ${wait}s before requesting another code.`, { retryAfterSec: wait });
    }
    if (Number(rows[0]?.n ?? 0) >= OTP_MAX_PER_HOUR) throw tooManyRequests("Too many codes requested. Try again in an hour.");
    const code = generateOtp();
    await pool.query(
      `INSERT INTO auth.otp_codes (id, phone, code_hash, expires_at, ip) VALUES ($1, $2, $3, now() + make_interval(mins => $4), $5)`,
      [newId(), phone, otpHash(config.OTP_PEPPER, phone, code), OTP_TTL_MIN, req.ip],
    );
    await ctx.sms.sendOtp(phone, code);
    return reply.status(202).send({ status: "otp_sent", expiresInSec: OTP_TTL_MIN * 60, resendAfterSec: OTP_COOLDOWN_SEC });
  });

  app.post("/otp/verify", strict(10), async (req, reply) => {
    if (!ctx.sms) throw new AppError(404, "NOT_ENABLED", "Phone sign-in is not enabled.");
    const body = otpVerifyBody.parse(req.body);
    const r = ctx.reqCtx(req);
    const invalid = new AppError(400, "OTP_INVALID", "The code is incorrect or has expired.");
    const user = await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ id: string; code_hash: string; attempts: number }>(
        `SELECT id, code_hash, attempts FROM auth.otp_codes
         WHERE phone = $1 AND consumed_at IS NULL AND expires_at > now()
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [body.phone],
      );
      const otp = rows[0];
      if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw invalid;
      if (!safeEqualHex(otp.code_hash, otpHash(config.OTP_PEPPER, body.phone, body.code))) {
        await db.query("UPDATE auth.otp_codes SET attempts = attempts + 1 WHERE id = $1", [otp.id]);
        return null; // commit the attempt counter, then fail outside the transaction
      }
      await db.query("UPDATE auth.otp_codes SET consumed_at = now() WHERE id = $1", [otp.id]);
      const existing = await repo.userByPhone(db, body.phone);
      if (existing) {
        if (!existing.phone_verified_at) await db.query("UPDATE auth.users SET phone_verified_at = now() WHERE id = $1", [existing.id]);
        return existing;
      }
      requireConsentForNewUser(body);
      const id = newId();
      await db.query(
        `INSERT INTO auth.users (id, phone, phone_verified_at, name, terms_version, terms_accepted_at) VALUES ($1, $2, now(), $3, $4, now())`,
        [id, body.phone, body.name ?? "", config.TERMS_VERSION],
      );
      await repo.audit(db, id, "signup", r, { method: "phone" });
      return (await repo.userById(db, id))!;
    });
    if (!user) throw invalid;
    return reply.send(await issueSession(req, reply, user, "login_otp"));
  });

  // ── Sessions ───────────────────────────────────────────────────────────────
  app.post("/refresh", strict(30), async (req, reply) => {
    const raw = req.cookies[COOKIE.refresh];
    const parsed = raw ? parseRefreshToken(raw) : null;
    if (!parsed) {
      ctx.clearSessionCookies(reply);
      throw unauthorized("Please sign in again.");
    }
    const r = ctx.reqCtx(req);
    const result = await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{
        id: string;
        user_id: string;
        refresh_hash: string;
        previous_hash: string | null;
        rotated_at: Date | null;
        expires_at: Date;
        revoked_at: Date | null;
      }>("SELECT id, user_id, refresh_hash, previous_hash, rotated_at, expires_at, revoked_at FROM auth.sessions WHERE id = $1 FOR UPDATE", [
        parsed.sessionId,
      ]);
      const s = rows[0];
      if (!s || s.revoked_at || s.expires_at < new Date()) return { kind: "invalid" as const };
      if (safeEqualHex(s.refresh_hash, parsed.hash)) {
        const next = newRefreshToken(s.id);
        await db.query(
          "UPDATE auth.sessions SET previous_hash = refresh_hash, refresh_hash = $2, rotated_at = now(), last_used_at = now(), ip = $3 WHERE id = $1",
          [s.id, next.hash, r.ip],
        );
        return { kind: "ok" as const, userId: s.user_id, sessionId: s.id, refresh: next.token };
      }
      if (s.previous_hash && safeEqualHex(s.previous_hash, parsed.hash)) {
        // Two tabs refreshed at once: the other request already rotated. Not an attack.
        if (s.rotated_at && Date.now() - s.rotated_at.getTime() < REFRESH_RACE_GRACE_SEC * 1000) return { kind: "race" as const };
        // An old token was replayed after the grace window: assume theft and kill the session.
        await db.query("UPDATE auth.sessions SET revoked_at = now(), revoke_reason = 'refresh_reuse' WHERE id = $1", [s.id]);
        await repo.audit(db, s.user_id, "refresh_reuse_detected", r);
        return { kind: "reuse" as const };
      }
      return { kind: "invalid" as const };
    });
    if (result.kind === "race") throw new AppError(409, "REFRESH_RACE", "Session refreshed in another tab. Retry.");
    if (result.kind !== "ok") {
      ctx.clearSessionCookies(reply);
      throw unauthorized("Please sign in again.");
    }
    const user = await repo.userById(pool, result.userId);
    if (!user || user.status !== "active") {
      ctx.clearSessionCookies(reply);
      throw unauthorized("Please sign in again.");
    }
    ctx.setSessionCookies(reply, await ctx.signer.sign(user.id, result.sessionId), result.refresh);
    return reply.send({ user: userDto(user, !!(await repo.profile(pool, user.id))) });
  });

  app.post("/logout", async (req, reply) => {
    const raw = req.cookies[COOKIE.refresh];
    const parsed = raw ? parseRefreshToken(raw) : null;
    if (parsed) {
      await pool.query("UPDATE auth.sessions SET revoked_at = now(), revoke_reason = 'logout' WHERE id = $1 AND revoked_at IS NULL", [
        parsed.sessionId,
      ]);
    }
    ctx.clearSessionCookies(reply);
    return reply.status(204).send();
  });

  app.post("/logout-all", { preHandler: app.authenticate }, async (req, reply) => {
    const u = currentUser(req);
    await pool.query("UPDATE auth.sessions SET revoked_at = now(), revoke_reason = 'logout_all' WHERE user_id = $1 AND revoked_at IS NULL", [u.id]);
    await repo.audit(pool, u.id, "logout_all", ctx.reqCtx(req));
    ctx.clearSessionCookies(reply);
    return reply.status(204).send();
  });

  app.get("/me", { preHandler: app.authenticate }, async (req) => {
    const u = currentUser(req);
    const { rows } = await pool.query("SELECT 1 FROM auth.sessions WHERE id = $1 AND revoked_at IS NULL", [u.sessionId]);
    if (!rows.length) throw unauthorized("Your session has ended. Please sign in again.");
    const user = await repo.userById(pool, u.id);
    if (!user) throw unauthorized();
    return { user: userDto(user, !!(await repo.profile(pool, u.id))) };
  });

  app.get("/sessions", { preHandler: app.authenticate }, async (req) => {
    const u = currentUser(req);
    const { rows } = await pool.query(
      `SELECT id, user_agent, ip, created_at, last_used_at FROM auth.sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() ORDER BY last_used_at DESC`,
      [u.id],
    );
    return {
      sessions: rows.map((s) => ({
        id: s.id,
        userAgent: s.user_agent,
        ip: s.ip,
        createdAt: s.created_at,
        lastUsedAt: s.last_used_at,
        current: s.id === u.sessionId,
      })),
    };
  });

  app.delete("/sessions/:id", { preHandler: app.authenticate }, async (req, reply) => {
    const u = currentUser(req);
    const { id } = idParams.parse(req.params);
    await pool.query("UPDATE auth.sessions SET revoked_at = now(), revoke_reason = 'user_revoked' WHERE id = $1 AND user_id = $2", [id, u.id]);
    await repo.audit(pool, u.id, "session_revoked", ctx.reqCtx(req), { sessionId: id });
    return reply.status(204).send();
  });

  // ── Passwords ─────────────────────────────────────────────────────────────
  app.post("/password/forgot", strict(3), async (req, reply) => {
    const { email } = emailOnlyBody.parse(req.body);
    const user = await repo.userByEmail(pool, email);
    if (user && user.status === "active") {
      const token = await createVerificationToken(pool, user.id, "password_reset", 60);
      await sendMail(req, emails.reset(email, `${config.APP_URL}/reset-password?token=${encodeURIComponent(token)}`));
      await repo.audit(pool, user.id, "password_reset_requested", ctx.reqCtx(req));
    }
    return reply.status(202).send({ status: "reset_sent_if_account_exists" });
  });

  app.post("/password/reset", strict(5), async (req, reply) => {
    const body = resetBody.parse(req.body);
    const passwordHash = await hashPassword(body.password);
    await withTransaction(pool, async (db) => {
      const { rows } = await db.query<{ user_id: string }>(
        `UPDATE auth.verification_tokens SET used_at = now()
         WHERE token_hash = $1 AND purpose = 'password_reset' AND used_at IS NULL AND expires_at > now() RETURNING user_id`,
        [sha256(body.token)],
      );
      const userId = rows[0]?.user_id;
      if (!userId) throw badRequest("This reset link is invalid or has expired.");
      await db.query(
        `UPDATE auth.users SET password_hash = $2, failed_login_count = 0, locked_until = NULL,
           email_verified_at = COALESCE(email_verified_at, now()), updated_at = now() WHERE id = $1`,
        [userId, passwordHash],
      );
      await db.query("UPDATE auth.sessions SET revoked_at = now(), revoke_reason = 'password_reset' WHERE user_id = $1 AND revoked_at IS NULL", [userId]);
      await repo.audit(db, userId, "password_reset", ctx.reqCtx(req));
    });
    ctx.clearSessionCookies(reply);
    return reply.send({ status: "password_updated" });
  });

  app.post("/password/change", { preHandler: app.authenticate, ...strict(5) }, async (req, reply) => {
    const u = currentUser(req);
    const body = changePasswordBody.parse(req.body);
    const user = await repo.userById(pool, u.id);
    if (!user) throw unauthorized();
    if (user.password_hash && !(await verifyPassword(user.password_hash, body.currentPassword))) {
      throw badRequest("Your current password is incorrect.");
    }
    if (!user.email) throw conflict("Add an email address before setting a password.");
    await pool.query("UPDATE auth.users SET password_hash = $2, updated_at = now() WHERE id = $1", [u.id, await hashPassword(body.newPassword)]);
    // Sign out every other device.
    await pool.query(
      "UPDATE auth.sessions SET revoked_at = now(), revoke_reason = 'password_changed' WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL",
      [u.id, u.sessionId],
    );
    await repo.audit(pool, u.id, "password_changed", ctx.reqCtx(req));
    return reply.send({ status: "password_updated" });
  });
}
