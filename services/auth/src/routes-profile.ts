import type { FastifyInstance } from "fastify";
import { ageFromDob, todayIn } from "@thalifit/core";
import { AppError, badRequest, currentUser, notFound, unauthorized, withTransaction } from "@thalifit/shared";
import type { AuthContext } from "./app.js";
import { repo } from "./repo.js";
import { userDto } from "./routes-auth.js";
import { deleteAccountBody, profileBody, weightPatchBody } from "./schemas.js";
import { profileDto, targetsForProfile } from "./targets.js";

export async function profileRoutes(app: FastifyInstance, ctx: AuthContext) {
  const { pool } = ctx;
  app.addHook("preHandler", app.authenticate);

  app.get("/profile", async (req) => {
    const u = currentUser(req);
    const p = await repo.profile(pool, u.id);
    if (!p) return { profile: null, targets: null };
    return { profile: profileDto(p), targets: targetsForProfile(p) };
  });

  app.put("/profile", async (req) => {
    const u = currentUser(req);
    const body = profileBody.parse(req.body);
    const age = ageFromDob(body.dateOfBirth, new Date(`${todayIn(body.timezone)}T12:00:00Z`));
    if (age < 18) throw new AppError(400, "AGE_RESTRICTED", "ThaliFit is for adults aged 18 and above.");
    if (age > 100) throw badRequest("Please check your date of birth.");
    const p = body.preferences;
    const sensitive = p.conditions.length > 0 || p.lifeStage !== "none";
    if (sensitive && !body.healthConsent) {
      throw new AppError(400, "HEALTH_CONSENT_REQUIRED", "Please consent to processing your health information to personalise your plan.");
    }
    if (p.lifeStage !== "none" && body.sex === "male") throw badRequest("Pregnancy/lactation is only applicable to female profiles.");

    const saved = await withTransaction(pool, async (db) => {
      if (body.name !== undefined || body.locale !== undefined) {
        await db.query("UPDATE auth.users SET name = COALESCE($2, name), locale = COALESCE($3, locale), updated_at = now() WHERE id = $1", [
          u.id,
          body.name ?? null,
          body.locale ?? null,
        ]);
      }
      await db.query(
        `INSERT INTO auth.profiles (user_id, sex, date_of_birth, height_cm, weight_kg, target_weight_kg, activity, goal, pace,
            preferences, target_overrides, timezone, health_consent_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12, CASE WHEN $13 THEN now() ELSE NULL END)
         ON CONFLICT (user_id) DO UPDATE SET sex = EXCLUDED.sex, date_of_birth = EXCLUDED.date_of_birth,
            height_cm = EXCLUDED.height_cm, weight_kg = EXCLUDED.weight_kg, target_weight_kg = EXCLUDED.target_weight_kg,
            activity = EXCLUDED.activity, goal = EXCLUDED.goal, pace = EXCLUDED.pace, preferences = EXCLUDED.preferences,
            target_overrides = EXCLUDED.target_overrides, timezone = EXCLUDED.timezone,
            health_consent_at = CASE WHEN $13 THEN COALESCE(auth.profiles.health_consent_at, now()) ELSE NULL END,
            updated_at = now()`,
        [
          u.id,
          body.sex,
          body.dateOfBirth,
          body.heightCm,
          body.weightKg,
          body.targetWeightKg ?? null,
          body.activity,
          body.goal,
          body.pace,
          JSON.stringify(sensitive || body.healthConsent ? p : { ...p, conditions: [], lifeStage: "none" }),
          JSON.stringify(body.targetOverrides),
          body.timezone,
          body.healthConsent,
        ],
      );
      await repo.audit(db, u.id, "profile_updated", ctx.reqCtx(req));
      return (await repo.profile(db, u.id))!;
    });
    return { profile: profileDto(saved), targets: targetsForProfile(saved) };
  });

  /** Used by the progress service when a newer weigh-in is logged. */
  app.patch("/profile/weight", async (req) => {
    const u = currentUser(req);
    const { weightKg } = weightPatchBody.parse(req.body);
    const { rows } = await pool.query("UPDATE auth.profiles SET weight_kg = $2, updated_at = now() WHERE user_id = $1 RETURNING user_id", [u.id, weightKg]);
    if (!rows.length) throw notFound("Complete your profile first.");
    const p = (await repo.profile(pool, u.id))!;
    return { targets: targetsForProfile(p) };
  });

  app.get("/profile/targets", async (req) => {
    const u = currentUser(req);
    const p = await repo.profile(pool, u.id);
    if (!p) throw new AppError(404, "PROFILE_INCOMPLETE", "Complete your profile to get personalised targets.");
    return { targets: targetsForProfile(p), preferences: p.preferences, timezone: p.timezone, goal: p.goal };
  });

  // ── Data-subject rights (DPDP Act 2023): access & erasure ─────────────────
  app.get("/account/export", async (req) => {
    const u = currentUser(req);
    const user = await repo.userById(pool, u.id);
    if (!user) throw unauthorized();
    const p = await repo.profile(pool, u.id);
    const sessions = await pool.query("SELECT created_at, last_used_at, user_agent, ip, revoked_at FROM auth.sessions WHERE user_id = $1", [u.id]);
    const audit = await pool.query("SELECT event, ip, created_at FROM auth.audit_log WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500", [u.id]);
    return {
      user: userDto(user, !!p),
      termsAcceptedAt: (await pool.query("SELECT terms_accepted_at, terms_version FROM auth.users WHERE id = $1", [u.id])).rows[0],
      profile: p ? profileDto(p) : null,
      sessions: sessions.rows,
      securityLog: audit.rows,
    };
  });

  app.delete("/account", async (req, reply) => {
    const u = currentUser(req);
    deleteAccountBody.parse(req.body);
    const { rowCount } = await pool.query("DELETE FROM auth.users WHERE id = $1", [u.id]);
    req.log.info({ userId: u.id, deleted: rowCount }, "account deleted");
    ctx.clearSessionCookies(reply);
    return reply.status(204).send();
  });
}
