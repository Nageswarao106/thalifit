import { randomUUID } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import helmet from "@fastify/helmet";
import { ZodError } from "zod";
import { AppError } from "./errors.js";
import { loggerOptions } from "./logger.js";

export interface CreateServerOptions {
  service: string;
  logLevel: string;
  /** Called by /readyz. Throw if the service cannot serve traffic (e.g. DB down). */
  readinessCheck?: () => Promise<void>;
  bodyLimit?: number;
  trustProxy?: FastifyServerOptions["trustProxy"];
}

const REQUEST_ID_RE = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Standard hardened Fastify instance used by every service:
 * - request ids propagated via x-request-id
 * - security headers (helmet)
 * - uniform JSON error envelope, no stack traces leaked
 * - liveness (/healthz) and readiness (/readyz) probes
 */
export function createServer(opts: CreateServerOptions): FastifyInstance {
  const app = Fastify({
    logger: loggerOptions(opts.service, opts.logLevel),
    bodyLimit: opts.bodyLimit ?? 512 * 1024,
    trustProxy: opts.trustProxy ?? true,
    requestIdHeader: false,
    genReqId: (req) => {
      const incoming = req.headers["x-request-id"];
      return typeof incoming === "string" && REQUEST_ID_RE.test(incoming) ? incoming : randomUUID();
    },
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false } },
  });

  app.register(helmet, {
    // APIs return JSON only; a strict CSP is harmless and blocks any accidental HTML rendering.
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "same-site" },
  });

  app.addHook("onSend", async (req, reply, payload) => {
    reply.header("x-request-id", req.id);
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
    return payload;
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof ZodError) {
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: "Some fields are invalid",
          details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
          requestId: req.id,
        },
      });
    }
    if (err instanceof AppError) {
      if (err.statusCode >= 500) req.log.error({ err }, "application error");
      return reply.status(err.statusCode).send({
        error: { code: err.code, message: err.message, details: err.details, requestId: req.id },
      });
    }
    const e = err as { statusCode?: number; code?: string; message?: string };
    if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
      // Fastify-native client errors (bad JSON, payload too large, rate limit, ...)
      return reply.status(e.statusCode).send({
        error: { code: e.code ?? "BAD_REQUEST", message: e.message ?? "Bad request", requestId: req.id },
      });
    }
    req.log.error({ err }, "unhandled error");
    return reply.status(500).send({
      error: { code: "INTERNAL_ERROR", message: "Something went wrong. Please try again.", requestId: req.id },
    });
  });

  app.setNotFoundHandler((req, reply) =>
    reply.status(404).send({ error: { code: "NOT_FOUND", message: "Route not found", requestId: req.id } }),
  );

  app.get("/healthz", { logLevel: "warn" }, async () => ({ status: "ok", service: opts.service }));
  app.get("/readyz", { logLevel: "warn" }, async (_req, reply) => {
    try {
      await opts.readinessCheck?.();
      return { status: "ready", service: opts.service };
    } catch (err) {
      app.log.warn({ err }, "readiness check failed");
      return reply.status(503).send({ status: "not_ready", service: opts.service });
    }
  });

  return app;
}

/** Listen and install graceful shutdown handlers (SIGTERM from orchestrators, SIGINT locally). */
export async function startServer(
  app: FastifyInstance,
  port: number,
  host = "0.0.0.0",
  onShutdown?: () => Promise<void>,
): Promise<void> {
  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, "shutting down gracefully");
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    try {
      await app.close();
      await onShutdown?.();
      process.exit(0);
    } catch (err) {
      app.log.error({ err }, "error during shutdown");
      process.exit(1);
    }
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
  await app.listen({ port, host });
}
