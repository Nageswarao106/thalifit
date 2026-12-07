import pino from "pino";
import { z } from "zod";
import { baseEnvSchema, createPool, jwtVerifyEnvSchema, loadConfig, loggerOptions, runMigrations, startServer } from "@thalifit/shared";
import { buildFoodApp } from "./app.js";
import { FOOD_SCHEMA, migrations } from "./migrations.js";
import { seedCatalog } from "./seed.js";

const schema = baseEnvSchema.merge(jwtVerifyEnvSchema).extend({
  PORT: z.coerce.number().int().default(4002),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().optional(),
});

async function main() {
  const config = loadConfig(schema);
  const log = pino(loggerOptions("food", config.LOG_LEVEL));
  const pool = createPool({ connectionString: config.DATABASE_URL, applicationName: "thalifit-food" });
  await runMigrations(pool, FOOD_SCHEMA, migrations, log);
  await seedCatalog(pool, log);
  const app = await buildFoodApp({ config, pool });
  await startServer(app, config.PORT, config.HOST, () => pool.end());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
