import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { importSPKI, jwtVerify, type KeyLike } from "jose";
import { unauthorized } from "./errors.js";

export interface AuthUser {
  id: string;
  sessionId: string;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

export interface VerifierOptions {
  publicKeyPem: string;
  issuer: string;
  audience: string;
}

export const ACCESS_TOKEN_ALG = "EdDSA";

/** Creates a verifier for access tokens issued by the auth service (Ed25519 / EdDSA). */
export async function createTokenVerifier(opts: VerifierOptions) {
  const key: KeyLike = await importSPKI(opts.publicKeyPem, ACCESS_TOKEN_ALG);
  return async function verify(token: string): Promise<AuthUser> {
    try {
      const { payload } = await jwtVerify(token, key, {
        issuer: opts.issuer,
        audience: opts.audience,
        algorithms: [ACCESS_TOKEN_ALG],
        clockTolerance: 5,
      });
      if (typeof payload.sub !== "string" || typeof payload.sid !== "string" || payload.typ !== "access") {
        throw new Error("malformed claims");
      }
      return { id: payload.sub, sessionId: payload.sid };
    } catch {
      throw unauthorized("Your session has expired. Please sign in again.");
    }
  };
}

export type TokenVerifier = Awaited<ReturnType<typeof createTokenVerifier>>;

export function bearerToken(req: FastifyRequest): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice(7).trim();
  return undefined;
}

/**
 * Registers `app.authenticate` — a preHandler that every protected route uses.
 * Each service verifies the JWT itself (zero-trust): the gateway is not the only line of defence.
 */
export function registerAuth(app: FastifyInstance, verify: TokenVerifier) {
  app.decorate("authenticate", async (req: FastifyRequest, _reply: FastifyReply) => {
    const token = bearerToken(req);
    if (!token) throw unauthorized();
    req.user = await verify(token);
  });
}

declare module "fastify" {
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

/** Narrow helper for handlers behind `app.authenticate`. */
export function currentUser(req: FastifyRequest): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
