import { createRemoteJWKSet, jwtVerify } from "jose";
import { unauthorized } from "@thalifit/shared";

export interface GoogleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export type GoogleVerifier = (idToken: string) => Promise<GoogleIdentity>;

/** Verifies a Google Identity Services ID token (signature, issuer, audience, expiry). */
export function createGoogleVerifier(clientId: string): GoogleVerifier {
  const jwks = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
  return async (idToken) => {
    try {
      const { payload } = await jwtVerify(idToken, jwks, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: clientId,
      });
      if (typeof payload.sub !== "string" || typeof payload.email !== "string") throw new Error("missing claims");
      return {
        sub: payload.sub,
        email: payload.email.toLowerCase(),
        emailVerified: payload.email_verified === true,
        name: typeof payload.name === "string" ? payload.name : "",
      };
    } catch {
      throw unauthorized("Google sign-in could not be verified. Please try again.");
    }
  };
}
