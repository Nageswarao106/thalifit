/**
 * Process supervisor shared by local dev and the single-container deployment.
 * Starts auth, food, planner and progress on loopback ports and the gateway on $PORT.
 * If any service exits, everything is stopped so the platform restarts the container
 * (fail fast — never run half a backend).
 */
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

export const SERVICES = [
  { name: "auth", port: 4001 },
  { name: "food", port: 4002 },
  { name: "planner", port: 4003 },
  { name: "progress", port: 4004 },
  { name: "gateway", port: null },
];

export function loadDotEnv(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[m[1]] = v;
  }
  return out;
}

async function waitHealthy(port, timeoutMs = 60_000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/healthz`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`service on port ${port} did not become healthy`);
}

export async function runAll({ mode, env, gatewayPort }) {
  const children = [];
  const stopAll = (code) => {
    for (const c of children) c.kill("SIGTERM");
    setTimeout(() => process.exit(code), 3000).unref();
  };
  process.on("SIGTERM", () => stopAll(0));
  process.on("SIGINT", () => stopAll(0));

  for (const svc of SERVICES) {
    const port = svc.port ?? gatewayPort;
    const cmd =
      mode === "dist"
        ? ["node", [new URL(`../services/${svc.name}/dist/index.js`, import.meta.url).pathname]]
        : ["node", ["--import", "tsx", `services/${svc.name}/src/index.ts`]];
    const child = spawn(cmd[0], cmd[1], {
      env: { ...process.env, ...env, PORT: String(port), HOST: svc.port ? "127.0.0.1" : "0.0.0.0" },
      stdio: "inherit",
    });
    child.on("exit", (code) => {
      console.error(`[supervisor] ${svc.name} exited with code ${code}; stopping all services`);
      stopAll(code || 1);
    });
    children.push(child);
    // Start sequentially: auth & food run migrations/seeding first.
    await waitHealthy(port);
    console.log(`[supervisor] ${svc.name} ready on :${port}`);
  }
  return children;
}
