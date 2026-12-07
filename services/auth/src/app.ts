import cookie from "@fastify/cookie";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  createServer,
  createTokenVerifier,
  registerAuth,
  registerRateLimit,
  type DbPool,
} from "@thalifit/shared";
import type { AuthConfig } from "./config.js";
import { createAccessTokenSigner, type AccessTokenSigner } from "./crypto.js";
import type { GoogleVerifier } from "./google.js";
import type { Mailer, SmsSender } from "./messaging.js";
import { authRoutes } from "./routes-auth.js";
import { profileRoutes } from "./routes-profile.js";

export interface AuthDeps {
  config: AuthConfig;
  pool: DbPool;
  mailer: Mailer;
  sms: SmsSender | null;
  google: GoogleVerifier | null;
}

export interface AuthContext extends AuthDeps {
  signer: AccessTokenSigner;
  reqCtx(req: FastifyRequest): { ip: string; ua: string };
  setSessionCookies(reply: FastifyReply, accessToken: string, refreshToken: string): void;
  clearSessionCookies(reply: FastifyReply): void;
}

export const COOKIE = { access: "tf_at", refresh: "tf_rt", loggedIn: "tf_li" } as const;

export async function buildAuthApp(deps: AuthDeps): Promise<FastifyInstance> {
  const { config, pool } = deps;
  const app = createServer({
    service: "auth",
    logLevel: config.LOG_LEVEL,
    readinessCheck: async () => void (await pool.query("SELECT 1")),
  });
  await app.register(cookie);
  await registerRateLimit(app, { redisUrl: config.REDIS_URL, max: 120, timeWindow: "1 minute", keyPrefix: "rl:auth" });
  registerAuth(
    app,
    await createTokenVerifier({ publicKeyPem: config.JWT_PUBLIC_KEY, issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE }),
  );

  const signer = await createAccessTokenSigner({
    privateKeyPem: config.JWT_PRIVATE_KEY,
    keyId: config.JWT_KEY_ID,
    issuer: config.JWT_ISSUER,
    audience: config.JWT_AUDIENCE,
    ttlSec: config.ACCESS_TOKEN_TTL_SEC,
  });

  const base = { httpOnly: true, secure: config.cookieSecure, domain: config.COOKIE_DOMAIN } as const;
  const refreshPath = `${config.API_PUBLIC_PREFIX}/v1/auth`;
  const ctx: AuthContext = {
    ...deps,
    signer,
    reqCtx: (req) => ({ ip: req.ip, ua: String(req.headers["user-agent"] ?? "") }),
    setSessionCookies(reply, accessToken, refreshToken) {
      const refreshMaxAge = config.REFRESH_TOKEN_TTL_DAYS * 86_400;
      reply.setCookie(COOKIE.access, accessToken, { ...base, sameSite: "lax", path: "/", maxAge: config.ACCESS_TOKEN_TTL_SEC });
      reply.setCookie(COOKIE.refresh, refreshToken, { ...base, sameSite: "strict", path: refreshPath, maxAge: refreshMaxAge });
      // Non-sensitive hint so the web app can route signed-in users without an API call.
      reply.setCookie(COOKIE.loggedIn, "1", { ...base, httpOnly: false, sameSite: "lax", path: "/", maxAge: refreshMaxAge });
    },
    clearSessionCookies(reply) {
      reply.clearCookie(COOKIE.access, { ...base, path: "/" });
      reply.clearCookie(COOKIE.refresh, { ...base, path: refreshPath });
      reply.clearCookie(COOKIE.loggedIn, { ...base, httpOnly: false, path: "/" });
    },
  };

  await app.register(async (r) => authRoutes(r, ctx), { prefix: "/v1/auth" });
  await app.register(async (r) => profileRoutes(r, ctx), { prefix: "/v1" });

  // Housekeeping: purge expired one-time secrets and dead sessions.
  const cleanup = async () => {
    try {
      await pool.query("DELETE FROM auth.otp_codes WHERE created_at < now() - interval '1 day'");
      await pool.query("DELETE FROM auth.verification_tokens WHERE expires_at < now() - interval '7 days'");
      await pool.query("DELETE FROM auth.sessions WHERE expires_at < now() - interval '7 days' OR revoked_at < now() - interval '30 days'");
      await pool.query("DELETE FROM auth.audit_log WHERE created_at < now() - interval '365 days'");
    } catch (err) {
      app.log.warn({ err }, "cleanup failed");
    }
  };
  const timer = setInterval(cleanup, 60 * 60 * 1000);
  timer.unref();
  app.addHook("onClose", async () => clearInterval(timer));

  return app;
}
