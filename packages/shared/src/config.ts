import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { z } from "zod";

/**
 * Derive a stable Ed25519 key pair from one high-entropy secret (JWT_KEY_SEED).
 * Lets hosting platforms generate a single random value (e.g. Render `generateValue`)
 * instead of operators copying PEM files around. The seed must be ≥32 chars of randomness.
 */
export function deriveEd25519FromSeed(seed: string): { JWT_PRIVATE_KEY: string; JWT_PUBLIC_KEY: string } {
  if (seed.length < 32) throw new Error("Invalid configuration: JWT_KEY_SEED must be at least 32 random characters");
  const raw = createHash("sha256").update(`thalifit-jwt-ed25519:${seed}`).digest();
  // PKCS#8 wrapper for a raw Ed25519 private key (RFC 8410)
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const priv = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  return {
    JWT_PRIVATE_KEY: priv.export({ type: "pkcs8", format: "pem" }).toString(),
    JWT_PUBLIC_KEY: createPublicKey(priv).export({ type: "spki", format: "pem" }).toString(),
  };
}

/** Base env every service understands. Services extend this with their own keys. */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  HOST: z.string().default("0.0.0.0"),
});

export const jwtVerifyEnvSchema = z.object({
  JWT_PUBLIC_KEY: z.string().min(40, "JWT_PUBLIC_KEY (PEM, SPKI Ed25519) is required"),
  JWT_ISSUER: z.string().default("thalifit-auth"),
  JWT_AUDIENCE: z.string().default("thalifit-api"),
});

/**
 * Parse and validate environment variables. Fails fast at boot with a readable
 * list of problems instead of failing later at request time.
 * PEM values may be provided with literal "\n" sequences (common in PaaS UIs).
 */
export function loadConfig<T extends z.ZodTypeAny>(schema: T, env: NodeJS.ProcessEnv = process.env): z.infer<T> {
  const normalised: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(env)) {
    normalised[k] = typeof v === "string" && v.includes("-----BEGIN") ? v.replace(/\\n/g, "\n") : v;
  }
  if (!normalised.JWT_PUBLIC_KEY && normalised.JWT_KEY_SEED) {
    Object.assign(normalised, deriveEd25519FromSeed(normalised.JWT_KEY_SEED));
  }
  const result = schema.safeParse(normalised);
  if (!result.success) {
    const problems = result.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${problems}`);
  }
  return result.data;
}

/** Comma separated list → trimmed array. */
export const csv = z
  .string()
  .default("")
  .transform((s) =>
    s
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  );

export const boolFromString = z
  .union([z.boolean(), z.string()])
  .transform((v) => (typeof v === "boolean" ? v : ["1", "true", "yes", "on"].includes(v.toLowerCase())));
