import pino from "pino";
import { createPool, loggerOptions, runMigrations, startServer } from "@thalifit/shared";
import { buildAuthApp } from "./app.js";
import { loadAuthConfig } from "./config.js";
import { createGoogleVerifier } from "./google.js";
import { createMailer, createSmsSender } from "./messaging.js";
import { AUTH_SCHEMA, migrations } from "./migrations.js";

async function main() {
  const config = loadAuthConfig();
  const log = pino(loggerOptions("auth", config.LOG_LEVEL));
  const pool = createPool({ connectionString: config.DATABASE_URL, applicationName: "thalifit-auth" });
  await runMigrations(pool, AUTH_SCHEMA, migrations, log);
  const app = await buildAuthApp({
    config,
    pool,
    mailer: createMailer(config, log),
    sms: createSmsSender(config, log),
    google: config.GOOGLE_CLIENT_ID ? createGoogleVerifier(config.GOOGLE_CLIENT_ID) : null,
  });
  await startServer(app, config.PORT, config.HOST, () => pool.end());
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
