import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import proxy from "@fastify/http-proxy";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  AppError,
  bearerToken,
  createServer,
  createServiceClient,
  createTokenVerifier,
  forbidden,
  registerRateLimit,
  unauthorized,
  upstreamError,
} from "@thalifit/shared";

export interface GatewayConfig {
  LOG_LEVEL: string;
  REDIS_URL?: string;
  JWT_PUBLIC_KEY: string;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  AUTH_URL: string;
  FOOD_URL: string;
  PLANNER_URL: string;
  PROGRESS_URL: string;
  ALLOWED_ORIGINS: string[];
  COOKIE_SECURE: boolean;
  COOKIE_DOMAIN?: string;
  API_PUBLIC_PREFIX: string;
  RATE_LIMIT_MAX: number;
  TRUST_PROXY: boolean | number | string;
}

const ACCESS_COOKIE = "tf_at";
const CSRF_HEADER = "x-requested-with";
const CSRF_VALUE = "thalifit";

/** Endpoints reachable without an access token. Everything else is rejected at the edge if unauthenticated. */
const PUBLIC_ROUTES = new Set([
  "/v1/auth/config",
  "/v1/auth/signup",
  "/v1/auth/login",
  "/v1/auth/verify-email",
  "/v1/auth/resend-verification",
  "/v1/auth/google",
  "/v1/auth/otp/request",
  "/v1/auth/otp/verify",
  "/v1/auth/refresh",
  "/v1/auth/logout",
  "/v1/auth/password/forgot",
  "/v1/auth/password/reset",
]);

/** Routes that exist on services but must never be reachable from the internet. */
const INTERNAL_ONLY = [/^\/v1\/catalog\//, /^\/v1\/account\/data/];

const pathOf = (url: string) => url.split("?")[0]!.replace(/\/+$/, "") || "/";

export async function buildGateway(config: GatewayConfig): Promise<FastifyInstance> {
  const app = createServer({
    service: "gateway",
    logLevel: config.LOG_LEVEL,
    bodyLimit: 256 * 1024,
    trustProxy:
      typeof config.TRUST_PROXY === "number"
        ? (_addr: string, hop: number) => hop < (config.TRUST_PROXY as number)
        : config.TRUST_PROXY,
    readinessCheck: async () => {
      const urls = [config.AUTH_URL, config.FOOD_URL, config.PLANNER_URL, config.PROGRESS_URL];
      const results = await Promise.all(urls.map((u) => fetch(`${u}/healthz`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false)));
      if (results.includes(false)) throw new Error("an upstream service is unhealthy");
    },
  });
  await app.register(cookie);
  await app.register(cors, {
    origin: (origin, cb) => cb(null, !origin || config.ALLOWED_ORIGINS.includes(origin)),
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["content-type", CSRF_HEADER, "x-request-id"],
    maxAge: 600,
  });
  await registerRateLimit(app, { redisUrl: config.REDIS_URL, max: config.RATE_LIMIT_MAX, timeWindow: "1 minute", keyPrefix: "rl:gw" });
  const verify = await createTokenVerifier({ publicKeyPem: config.JWT_PUBLIC_KEY, issuer: config.JWT_ISSUER, audience: config.JWT_AUDIENCE });

  // ── Edge security checks for every API request ─────────────────────────────
  app.addHook("onRequest", async (req) => {
    const path = pathOf(req.url);
    if (!path.startsWith("/v1/")) return;
    if (INTERNAL_ONLY.some((re) => re.test(path))) throw new AppError(404, "NOT_FOUND", "Route not found");

    // CSRF: state-changing requests must carry our custom header (browsers can't add it cross-site
    // without a CORS preflight, which we only allow for our own origins) and a trusted Origin if present.
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      if (req.headers[CSRF_HEADER] !== CSRF_VALUE) throw forbidden("Missing request header. Please refresh the page.");
      const origin = req.headers.origin;
      if (origin && !config.ALLOWED_ORIGINS.includes(origin)) throw forbidden("Request origin not allowed.");
    }

    // Browser sessions use an httpOnly cookie; services expect a bearer token.
    const token = bearerToken(req) ?? req.cookies[ACCESS_COOKIE];
    if (token) req.headers.authorization = `Bearer ${token}`;
    if (!PUBLIC_ROUTES.has(path) && req.method !== "OPTIONS") {
      if (!token) throw unauthorized();
      req.user = await verify(token);
    }
  });

  const forward = (req: FastifyRequest, headers: Record<string, string | string[] | undefined>) => {
    const out: Record<string, string | string[]> = {};
    for (const [k, v] of Object.entries(headers)) if (v !== undefined) out[k] = v;
    if (req.headers.authorization) out.authorization = req.headers.authorization;
    out["x-request-id"] = req.id;
    out["x-forwarded-for"] = req.ip;
    if (!pathOf(req.url).startsWith("/v1/auth/")) delete out.cookie; // only the auth service needs cookies
    return out;
  };

  const routes: [string, string][] = [
    ["/v1/auth", config.AUTH_URL],
    ["/v1/profile", config.AUTH_URL],
    ["/v1/foods", config.FOOD_URL],
    ["/v1/meal-templates", config.FOOD_URL],
    ["/v1/plans", config.PLANNER_URL],
    ["/v1/diary", config.PLANNER_URL],
    ["/v1/today", config.PLANNER_URL],
    ["/v1/workouts", config.PLANNER_URL],
    ["/v1/exports", config.PLANNER_URL],
    ["/v1/progress", config.PROGRESS_URL],
  ];
  for (const [prefix, upstream] of routes) {
    await app.register(proxy, {
      upstream,
      prefix,
      rewritePrefix: prefix,
      http: { requestOptions: { timeout: 20_000 } },
      replyOptions: { rewriteRequestHeaders: (req, headers) => forward(req as FastifyRequest, headers) },
    });
  }

  // ── Orchestrated account operations (DPDP rights: access & erasure) ───────
  const call = {
    auth: createServiceClient(config.AUTH_URL, "auth"),
    food: createServiceClient(config.FOOD_URL, "food"),
    planner: createServiceClient(config.PLANNER_URL, "planner"),
    progress: createServiceClient(config.PROGRESS_URL, "progress"),
  };

  app.get("/v1/account/export", async (req, reply) => {
    const token = bearerToken(req)!;
    const opts = { token, requestId: req.id, timeoutMs: 20_000 };
    const [account, food, planner, progress] = await Promise.all([
      call.auth("/v1/account/export", opts),
      call.food("/v1/account/data", opts),
      call.planner("/v1/account/data", opts),
      call.progress("/v1/account/data", opts),
    ]);
    return reply
      .header("content-disposition", `attachment; filename="thalifit-my-data-${new Date().toISOString().slice(0, 10)}.json"`)
      .send({ exportedAt: new Date().toISOString(), account, food, planner, progress });
  });

  app.delete("/v1/account", async (req, reply) => {
    z.object({ confirm: z.literal("DELETE") }).parse(req.body);
    const token = bearerToken(req)!;
    const opts = { method: "DELETE" as const, token, requestId: req.id, timeoutMs: 20_000 };
    const results = await Promise.allSettled([
      call.food("/v1/account/data", opts),
      call.planner("/v1/account/data", opts),
      call.progress("/v1/account/data", opts),
    ]);
    if (results.some((r) => r.status === "rejected")) {
      req.log.error({ results: results.map((r) => r.status) }, "account erasure incomplete; identity kept so the user can retry");
      throw upstreamError("We couldn't delete all your data just now. Nothing was lost — please try again.");
    }
    await call.auth("/v1/account", { ...opts, body: { confirm: "DELETE" } });
    const base = { domain: config.COOKIE_DOMAIN, secure: config.COOKIE_SECURE };
    reply.clearCookie(ACCESS_COOKIE, { ...base, path: "/" });
    reply.clearCookie("tf_rt", { ...base, path: `${config.API_PUBLIC_PREFIX}/v1/auth` });
    reply.clearCookie("tf_li", { ...base, path: "/" });
    return reply.status(204).send();
  });

  app.get("/", async () => ({ service: "thalifit-api", status: "ok", docs: "/v1" }));
  return app;
}
