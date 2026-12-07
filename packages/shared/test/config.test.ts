import { describe, expect, it } from "vitest";
import { SignJWT, importPKCS8 } from "jose";
import { z } from "zod";
import { createTokenVerifier, deriveEd25519FromSeed, jwtVerifyEnvSchema, loadConfig } from "../src/index.js";

describe("JWT_KEY_SEED", () => {
  const seed = "x".repeat(20) + "0123456789abcdefghijklmnop";

  it("derives the same key pair every time and different pairs for different seeds", () => {
    expect(deriveEd25519FromSeed(seed)).toEqual(deriveEd25519FromSeed(seed));
    expect(deriveEd25519FromSeed(seed).JWT_PUBLIC_KEY).not.toBe(deriveEd25519FromSeed(`${seed}!`).JWT_PUBLIC_KEY);
  });

  it("rejects short seeds", () => {
    expect(() => deriveEd25519FromSeed("too-short")).toThrow(/32/);
  });

  it("is applied by loadConfig, and tokens signed with the derived key verify", async () => {
    const cfg = loadConfig(jwtVerifyEnvSchema.extend({ JWT_PRIVATE_KEY: z.string() }), { JWT_KEY_SEED: seed });
    const key = await importPKCS8(cfg.JWT_PRIVATE_KEY, "EdDSA");
    const token = await new SignJWT({ typ: "access", sid: "s1" })
      .setProtectedHeader({ alg: "EdDSA" })
      .setSubject("u1")
      .setIssuer(cfg.JWT_ISSUER)
      .setAudience(cfg.JWT_AUDIENCE)
      .setExpirationTime("1m")
      .sign(key);
    const verify = await createTokenVerifier({ publicKeyPem: cfg.JWT_PUBLIC_KEY, issuer: cfg.JWT_ISSUER, audience: cfg.JWT_AUDIENCE });
    expect(await verify(token)).toEqual({ id: "u1", sessionId: "s1" });
  });
});
