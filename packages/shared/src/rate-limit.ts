import type { FastifyInstance } from "fastify";
import rateLimit from "@fastify/rate-limit";
import { Redis } from "ioredis";

/**
 * Registers rate limiting. Uses Redis when REDIS_URL is configured so limits are
 * shared across replicas; falls back to in-memory (fine for a single instance).
 */
export async function registerRateLimit(
  app: FastifyInstance,
  opts: { redisUrl?: string; max: number; timeWindow: string; keyPrefix: string },
): Promise<Redis | undefined> {
  const redis = opts.redisUrl
    ? new Redis(opts.redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false })
    : undefined;
  redis?.on("error", (err) => app.log.warn({ err: err.message }, "redis error (rate limiting degrades to allow)"));
  await app.register(rateLimit, {
    global: true,
    max: opts.max,
    timeWindow: opts.timeWindow,
    nameSpace: `${opts.keyPrefix}:`,
    redis,
    skipOnError: true,
    allowList: (req) => req.url === "/healthz" || req.url === "/readyz",
    errorResponseBuilder: (req, ctx) => ({
      statusCode: 429,
      code: "TOO_MANY_REQUESTS",
      message: `Too many requests. Try again in ${Math.ceil(ctx.ttl / 1000)}s.`,
      requestId: req.id,
    }),
  });
  if (redis) app.addHook("onClose", async () => void redis.quit());
  return redis;
}
