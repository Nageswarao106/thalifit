#!/usr/bin/env node
/** Local development: run every backend service from source, plus the Next.js web app. */
import { spawn } from "node:child_process";
import { loadDotEnv, runAll } from "./run-services.mjs";

const env = loadDotEnv(new URL("../.env", import.meta.url).pathname);
await runAll({ mode: "src", env, gatewayPort: 8080 });
if (!process.argv.includes("--no-web")) {
  spawn("pnpm", ["--filter", "@thalifit/web", "dev"], { stdio: "inherit", env: { ...process.env, ...env } });
}
