import { z } from "zod";
import { baseEnvSchema, boolFromString, csv, jwtVerifyEnvSchema, loadConfig, startServer } from "@thalifit/shared";
import { buildGateway } from "./app.js";

const schema = baseEnvSchema.merge(jwtVerifyEnvSchema).extend({
  PORT: z.coerce.number().int().default(8080),
  REDIS_URL: z.string().optional(),
  AUTH_URL: z.string().url().default("http://127.0.0.1:4001"),
  FOOD_URL: z.string().url().default("http://127.0.0.1:4002"),
  PLANNER_URL: z.string().url().default("http://127.0.0.1:4003"),
  PROGRESS_URL: z.string().url().default("http://127.0.0.1:4004"),
  ALLOWED_ORIGINS: csv,
  COOKIE_SECURE: boolFromString.optional(),
  COOKIE_DOMAIN: z.string().optional(),
  API_PUBLIC_PREFIX: z.string().default("/api"),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).default(300),
  /** true | number of hops | comma-separated CIDRs. Default: one hop (the platform load balancer). */
  TRUST_PROXY: z
    .string()
    .default("1")
    .transform((v) => (v === "true" ? true : v === "false" ? false : /^\d+$/.test(v) ? Number(v) : v)),
});

async function main() {
  const c = loadConfig(schema);
  if (c.NODE_ENV === "production" && c.ALLOWED_ORIGINS.length === 0) {
    throw new Error("Invalid configuration: ALLOWED_ORIGINS must list your web app origin(s) in production");
  }
  const app = await buildGateway({ ...c, COOKIE_SECURE: c.COOKIE_SECURE ?? c.NODE_ENV === "production" });
  await startServer(app, c.PORT, c.HOST);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
