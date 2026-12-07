import pino from "pino";
import { z } from "zod";
import { baseEnvSchema, createPool, jwtVerifyEnvSchema, loadConfig, loggerOptions, runMigrations, startServer } from "@thalifit/shared";
import { buildPlannerApp } from "./app.js";
import { createUpstreams } from "./clients.js";
import { PLANNER_SCHEMA, migrations } from "./migrations.js";

const schema = baseEnvSchema.merge(jwtVerifyEnvSchema).extend({
  PORT: z.coerce.number().int().default(4003),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().optional(),
  AUTH_SERVICE_URL: z.string().url().default("http://127.0.0.1:4001"),
  FOOD_SERVICE_URL: z.string().url().default("http://127.0.0.1:4002"),
});

async function main() {
  const config = loadConfig(schema);
  const log = pino(loggerOptions("planner", config.LOG_LEVEL));
  const pool = createPool({ connectionString: config.DATABASE_URL, applicationName: "thalifit-planner" });
  await runMigrations(pool, PLANNER_SCHEMA, migrations, log);
  const app = await buildPlannerApp({ config, pool, upstreams: createUpstreams(config.AUTH_SERVICE_URL, config.FOOD_SERVICE_URL) });
  await startServer(app, config.PORT, config.HOST, () => pool.end());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
