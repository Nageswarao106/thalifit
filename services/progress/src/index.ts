import pino from "pino";
import { z } from "zod";
import {
  baseEnvSchema,
  createPool,
  createServiceClient,
  jwtVerifyEnvSchema,
  loadConfig,
  loggerOptions,
  runMigrations,
  startServer,
} from "@thalifit/shared";
import { PROGRESS_SCHEMA, buildProgressApp, migrations, type ProfileClient } from "./app.js";

const schema = baseEnvSchema.merge(jwtVerifyEnvSchema).extend({
  PORT: z.coerce.number().int().default(4004),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().optional(),
  AUTH_SERVICE_URL: z.string().url().default("http://127.0.0.1:4001"),
});

async function main() {
  const config = loadConfig(schema);
  const log = pino(loggerOptions("progress", config.LOG_LEVEL));
  const pool = createPool({ connectionString: config.DATABASE_URL, applicationName: "thalifit-progress" });
  await runMigrations(pool, PROGRESS_SCHEMA, migrations, log);
  const auth = createServiceClient(config.AUTH_SERVICE_URL, "profile service");
  const profile: ProfileClient = {
    syncWeight: async (token, requestId, weightKg) => void (await auth("/v1/profile/weight", { method: "PATCH", body: { weightKg }, token, requestId })),
    getProfile: async (token, requestId) => {
      const res = await auth<{ profile: { heightCm: number; targetWeightKg: number | null; timezone: string } | null }>("/v1/profile", { token, requestId });
      return res.profile;
    },
  };
  const app = await buildProgressApp({ config, pool, profile });
  await startServer(app, config.PORT, config.HOST, () => pool.end());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
