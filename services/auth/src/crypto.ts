import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { SignJWT, importPKCS8, type KeyLike } from "jose";
import { ACCESS_TOKEN_ALG } from "@thalifit/shared";

/** OWASP-recommended Argon2id parameters (m=19 MiB, t=2, p=1). */
// algorithm 2 = Argon2id (const enum value inlined for isolatedModules builds)
const ARGON_OPTS = { algorithm: 2, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, ARGON_OPTS);

export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

/** Pre-computed hash used to equalise timing when the account does not exist. */
let dummyHash: Promise<string> | undefined;
export async function burnPasswordCheck(password: string): Promise<void> {
  dummyHash ??= hashPassword("timing-equaliser-not-a-real-password");
  await verifyPassword(await dummyHash, password);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const newId = () => randomUUID();

export function safeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

export function otpHash(pepper: string, phone: string, code: string): string {
  return createHmac("sha256", pepper).update(`${phone}:${code}`).digest("hex");
}

export const generateOtp = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

export interface AccessTokenSigner {
  sign(userId: string, sessionId: string): Promise<string>;
}

export async function createAccessTokenSigner(opts: {
  privateKeyPem: string;
  keyId: string;
  issuer: string;
  audience: string;
  ttlSec: number;
}): Promise<AccessTokenSigner> {
  const key: KeyLike = await importPKCS8(opts.privateKeyPem, ACCESS_TOKEN_ALG);
  return {
    sign: (userId, sessionId) =>
      new SignJWT({ typ: "access", sid: sessionId })
        .setProtectedHeader({ alg: ACCESS_TOKEN_ALG, kid: opts.keyId, typ: "JWT" })
        .setSubject(userId)
        .setIssuer(opts.issuer)
        .setAudience(opts.audience)
        .setIssuedAt()
        .setJti(randomUUID())
        .setExpirationTime(`${opts.ttlSec}s`)
        .sign(key),
  };
}

/**
 * Refresh tokens are opaque: "<sessionId>.<secret>". Only sha256(secret) is stored,
 * so a database leak does not leak usable tokens.
 */
export function newRefreshToken(sessionId: string): { token: string; hash: string } {
  const secret = randomToken(32);
  return { token: `${sessionId}.${secret}`, hash: sha256(secret) };
}

export function parseRefreshToken(token: string): { sessionId: string; hash: string } | null {
  const m = /^([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,})$/.exec(token);
  if (!m) return null;
  return { sessionId: m[1]!, hash: sha256(m[2]!) };
}
