#!/usr/bin/env node
/**
 * Keeps the Content-Security-Policy in vercel.json strict (no 'unsafe-inline' scripts).
 * Angular's pre-rendered pages contain a few small inline bootstrap scripts; this hashes
 * every executable inline <script> in the build and checks that vercel.json allows exactly
 * those. Run after `ng build`:
 *   node scripts/csp.mjs          → fails if vercel.json is out of date (CI)
 *   node scripts/csp.mjs --write  → updates vercel.json
 */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const app = new URL("..", import.meta.url).pathname;
const dist = join(app, "dist/browser");
const vercelPath = join(app, "vercel.json");

const hashes = new Set();
for (const f of readdirSync(dist, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".html"))) {
  const html = readFileSync(join(dist, f), "utf8");
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/type=["']?application\/(ld\+)?json/.test(m[1])) continue; // data, not executed
    hashes.add(`'sha256-${createHash("sha256").update(m[2], "utf8").digest("base64")}'`);
  }
}
const scriptHashes = [...hashes].sort();

const csp = [
  "default-src 'self'",
  `script-src 'self' ${scriptHashes.join(" ")} https://accounts.google.com/gsi/client`,
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data: blob: https://*.googleusercontent.com",
  "font-src 'self' data:",
  "connect-src 'self' https://accounts.google.com/gsi/",
  "frame-src https://accounts.google.com/gsi/",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "upgrade-insecure-requests",
].join("; ");

const vercel = JSON.parse(readFileSync(vercelPath, "utf8"));
const global = vercel.headers.find((h) => h.source === "/(.*)");
const header = global.headers.find((h) => h.key === "Content-Security-Policy");

if (process.argv.includes("--write")) {
  header.value = csp;
  writeFileSync(vercelPath, `${JSON.stringify(vercel, null, 2)}\n`);
  console.log(`vercel.json CSP updated (${scriptHashes.length} inline script hashes).`);
} else if (header.value !== csp) {
  console.error("vercel.json Content-Security-Policy does not match the build's inline scripts.\nRun: pnpm --filter @thalifit/web csp:write");
  process.exit(1);
} else {
  console.log(`CSP OK (${scriptHashes.length} inline script hashes).`);
}
