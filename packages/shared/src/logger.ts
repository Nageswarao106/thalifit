import pino, { type LoggerOptions } from "pino";

/** Paths that must never reach log storage (PII / secrets). */
export const REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.newPassword",
  "*.currentPassword",
  "*.code",
  "*.otp",
  "*.token",
  "*.idToken",
  "*.refreshToken",
  "*.accessToken",
];

export function loggerOptions(service: string, level: string): LoggerOptions {
  return {
    level,
    base: { service },
    redact: { paths: REDACT_PATHS, censor: "[REDACTED]" },
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      level: (label) => ({ level: label }),
    },
  };
}

/** Mask an email or phone for audit/log lines: a***@gmail.com, +91******3210 */
export function maskIdentifier(value: string): string {
  if (value.includes("@")) {
    const [user = "", domain = ""] = value.split("@");
    return `${user.slice(0, 1)}***@${domain}`;
  }
  return value.length > 4 ? `${value.slice(0, 3)}${"*".repeat(Math.max(0, value.length - 7))}${value.slice(-4)}` : "****";
}
