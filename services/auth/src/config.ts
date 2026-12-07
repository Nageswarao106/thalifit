import { z } from "zod";
import { baseEnvSchema, boolFromString, loadConfig } from "@thalifit/shared";

export const authEnvSchema = baseEnvSchema.extend({
  PORT: z.coerce.number().int().default(4001),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().optional(),
  JWT_PRIVATE_KEY: z.string().min(40, "JWT_PRIVATE_KEY (PEM, PKCS8 Ed25519) is required"),
  JWT_PUBLIC_KEY: z.string().min(40),
  JWT_KEY_ID: z.string().default("k1"),
  JWT_ISSUER: z.string().default("thalifit-auth"),
  JWT_AUDIENCE: z.string().default("thalifit-api"),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
  APP_URL: z.string().url().default("http://localhost:3000"),
  API_PUBLIC_PREFIX: z.string().default("/api"),
  COOKIE_SECURE: boolFromString.optional(),
  COOKIE_DOMAIN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  EMAIL_PROVIDER: z.enum(["console", "smtp", "brevo", "memory"]).default("console"),
  BREVO_API_KEY: z.string().optional(),
  SMTP_URL: z.string().optional(),
  EMAIL_FROM: z.string().default("ThaliFit <no-reply@thalifit.app>"),
  SMS_PROVIDER: z.enum(["console", "msg91", "twilio", "memory", "disabled"]).default("console"),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  OTP_PEPPER: z.string().min(16, "OTP_PEPPER must be a long random secret"),
  TERMS_VERSION: z.string().default("2026-12"),
  /** Multiplies per-route rate limits (tests use a higher value). */
  RATE_LIMIT_SCALE: z.coerce.number().min(0.1).max(100).default(1),
});

export type AuthConfig = z.infer<typeof authEnvSchema> & { cookieSecure: boolean };

export function loadAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const c = loadConfig(authEnvSchema, env);
  if (c.NODE_ENV === "production") {
    if (c.EMAIL_PROVIDER !== "smtp" && c.EMAIL_PROVIDER !== "brevo") {
      throw new Error("Invalid configuration: EMAIL_PROVIDER must be smtp or brevo in production");
    }
    if (c.SMS_PROVIDER === "console" || c.SMS_PROVIDER === "memory") {
      throw new Error("Invalid configuration: SMS_PROVIDER must be msg91, twilio or disabled in production");
    }
  }
  return { ...c, cookieSecure: c.COOKIE_SECURE ?? c.NODE_ENV === "production" };
}
