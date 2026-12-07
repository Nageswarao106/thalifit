#!/usr/bin/env node
/**
 * Creates a local .env with freshly generated secrets (Ed25519 JWT keys, OTP pepper).
 * Never commits secrets: .env is git-ignored. Safe to re-run (won't overwrite).
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { generateKeyPairSync, randomBytes } from "node:crypto";

const target = new URL("../.env", import.meta.url);
if (existsSync(target) && !process.argv.includes("--force")) {
  console.log(".env already exists — leaving it untouched (use --force to regenerate).");
  process.exit(0);
}
const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pem = (k, type) => k.export({ type, format: "pem" }).toString().trim().replace(/\n/g, "\\n");
const template = readFileSync(new URL("../.env.example", import.meta.url), "utf8");
const env = template
  .replace(/^JWT_PRIVATE_KEY=.*$/m, `JWT_PRIVATE_KEY="${pem(privateKey, "pkcs8")}"`)
  .replace(/^JWT_PUBLIC_KEY=.*$/m, `JWT_PUBLIC_KEY="${pem(publicKey, "spki")}"`)
  .replace(/^OTP_PEPPER=.*$/m, `OTP_PEPPER=${randomBytes(32).toString("base64url")}`);
writeFileSync(target, env, { mode: 0o600 });
console.log("Created .env with new secrets.");
