import { generateKeyPairSync } from "node:crypto";
import { randomUUID } from "node:crypto";
import { SignJWT, importPKCS8 } from "jose";
import { createPool, type DbPool } from "../packages/shared/src/index.js";

/** Ephemeral Ed25519 key pair for tests (never reused outside a test run). */
export function testKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return {
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
    privateKeyPem: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  };
}

export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5432/thalifit_test";

export async function freshSchema(schema: string): Promise<DbPool> {
  const pool = createPool({ connectionString: TEST_DATABASE_URL, applicationName: `test-${schema}`, ssl: false, max: 5 });
  await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  return pool;
}

/** Extract `name=value` pairs from Set-Cookie headers into a Cookie header string. */
export function cookieJar() {
  const jar = new Map<string, string>();
  return {
    absorb(setCookie: string | string[] | undefined) {
      for (const c of Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : []) {
        const [pair] = c.split(";");
        const [name, ...rest] = pair!.split("=");
        const value = rest.join("=");
        if (/max-age=0|expires=thu, 01 jan 1970/i.test(c) || value === "") jar.delete(name!.trim());
        else jar.set(name!.trim(), value);
      }
    },
    get: (name: string) => jar.get(name),
    header: () => [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
  };
}

/** Mint an access token exactly like the auth service does. */
export async function signTestToken(privateKeyPem: string, userId: string = randomUUID(), sessionId: string = randomUUID()) {
  const key = await importPKCS8(privateKeyPem, "EdDSA");
  return new SignJWT({ typ: "access", sid: sessionId })
    .setProtectedHeader({ alg: "EdDSA" })
    .setSubject(userId)
    .setIssuer("thalifit-auth")
    .setAudience("thalifit-api")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key);
}
