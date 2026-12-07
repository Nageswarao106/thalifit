import nodemailer from "nodemailer";
import type { FastifyBaseLogger } from "fastify";
import { maskIdentifier } from "@thalifit/shared";
import type { AuthConfig } from "./config.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(msg: EmailMessage): Promise<void>;
}

export interface SmsSender {
  sendOtp(phone: string, code: string): Promise<void>;
}

/** In-memory providers are used by automated tests. */
export class MemoryMailer implements Mailer {
  readonly sent: EmailMessage[] = [];
  /** Simulate a provider outage in tests. */
  failing = false;
  async send(msg: EmailMessage) {
    if (this.failing) throw new Error("simulated email outage");
    this.sent.push(msg);
  }
}
export class MemorySms implements SmsSender {
  readonly sent: { phone: string; code: string }[] = [];
  async sendOtp(phone: string, code: string) {
    this.sent.push({ phone, code });
  }
}

/** Parse `Name <email@x>` or a bare address. */
export function parseFrom(from: string): { name?: string; email: string } {
  const m = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return m ? { name: m[1] || undefined, email: m[2]!.trim() } : { email: from.trim() };
}

/**
 * Brevo transactional email over HTTPS (port 443). Works on hosts that block
 * outbound SMTP ports (e.g. Render free web services).
 */
export function brevoMailer(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): Mailer {
  const sender = parseFrom(from);
  return {
    async send(msg) {
      const res = await fetchImpl("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        signal: AbortSignal.timeout(10_000),
        headers: { "api-key": apiKey, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ sender, to: [{ email: msg.to }], subject: msg.subject, htmlContent: msg.html, textContent: msg.text }),
      });
      if (!res.ok) {
        const detail = (await res.text().catch(() => "")).slice(0, 300);
        throw new Error(`Brevo responded ${res.status}: ${detail}`);
      }
    },
  };
}

export function createMailer(cfg: AuthConfig, log: FastifyBaseLogger): Mailer {
  if (cfg.EMAIL_PROVIDER === "memory") return new MemoryMailer();
  if (cfg.EMAIL_PROVIDER === "brevo") {
    if (!cfg.BREVO_API_KEY) throw new Error("BREVO_API_KEY is required when EMAIL_PROVIDER=brevo");
    return brevoMailer(cfg.BREVO_API_KEY, cfg.EMAIL_FROM);
  }
  if (cfg.EMAIL_PROVIDER === "smtp") {
    if (!cfg.SMTP_URL) throw new Error("SMTP_URL is required when EMAIL_PROVIDER=smtp");
    // Fail fast (not after a 2-minute hang) when a host blocks SMTP ports.
    const url = new URL(cfg.SMTP_URL);
    for (const [k, v] of [["connectionTimeout", "10000"], ["greetingTimeout", "10000"], ["socketTimeout", "15000"]] as const) {
      if (!url.searchParams.has(k)) url.searchParams.set(k, v);
    }
    const transport = nodemailer.createTransport(url.toString());
    return {
      async send(msg) {
        await transport.sendMail({ from: cfg.EMAIL_FROM, ...msg });
      },
    };
  }
  // Development only: print links to the log instead of sending.
  return {
    async send(msg) {
      log.info({ to: msg.to, subject: msg.subject, body: msg.text }, "[dev email]");
    },
  };
}

export function createSmsSender(cfg: AuthConfig, log: FastifyBaseLogger): SmsSender | null {
  switch (cfg.SMS_PROVIDER) {
    case "disabled":
      return null;
    case "memory":
      return new MemorySms();
    case "console":
      return {
        async sendOtp(phone, code) {
          log.info({ phone: maskIdentifier(phone), code }, "[dev sms] OTP");
        },
      };
    case "msg91":
      if (!cfg.MSG91_AUTH_KEY || !cfg.MSG91_TEMPLATE_ID) throw new Error("MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required");
      return {
        async sendOtp(phone, code) {
          // MSG91 OTP API (DLT-registered template). Phone without '+'.
          const url = new URL("https://control.msg91.com/api/v5/otp");
          url.searchParams.set("template_id", cfg.MSG91_TEMPLATE_ID!);
          url.searchParams.set("mobile", phone.replace("+", ""));
          url.searchParams.set("otp", code);
          const res = await fetch(url, { method: "POST", headers: { authkey: cfg.MSG91_AUTH_KEY! } });
          if (!res.ok) throw new Error(`MSG91 responded ${res.status}`);
        },
      };
    case "twilio":
      if (!cfg.TWILIO_ACCOUNT_SID || !cfg.TWILIO_AUTH_TOKEN || !cfg.TWILIO_FROM) throw new Error("Twilio credentials are required");
      return {
        async sendOtp(phone, code) {
          const body = new URLSearchParams({ To: phone, From: cfg.TWILIO_FROM!, Body: `${code} is your ThaliFit verification code. It expires in 5 minutes.` });
          const auth = Buffer.from(`${cfg.TWILIO_ACCOUNT_SID}:${cfg.TWILIO_AUTH_TOKEN}`).toString("base64");
          const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${cfg.TWILIO_ACCOUNT_SID}/Messages.json`, {
            method: "POST",
            headers: { authorization: `Basic ${auth}`, "content-type": "application/x-www-form-urlencoded" },
            body,
          });
          if (!res.ok) throw new Error(`Twilio responded ${res.status}`);
        },
      };
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="font-family:system-ui,sans-serif;background:#f1f5f9;padding:24px">
  <div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:28px">
  <h2 style="margin:0 0 12px;color:#0f172a">${esc(title)}</h2>${bodyHtml}
  <p style="color:#64748b;font-size:12px;margin-top:24px">If you did not request this, you can ignore this email.</p>
  </div></body></html>`;
}

export const emails = {
  verify(to: string, name: string, link: string): EmailMessage {
    return {
      to,
      subject: "Verify your ThaliFit email",
      text: `Namaste ${name || ""}! Verify your email: ${link}\nThis link expires in 24 hours.`,
      html: layout("Verify your email", `<p>Namaste ${esc(name || "")}! Tap below to verify your email.</p>
        <p><a href="${esc(link)}" style="background:#059669;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:700">Verify email</a></p>
        <p style="font-size:12px;color:#64748b">This link expires in 24 hours.</p>`),
    };
  },
  reset(to: string, link: string): EmailMessage {
    return {
      to,
      subject: "Reset your ThaliFit password",
      text: `Reset your password: ${link}\nThis link expires in 1 hour.`,
      html: layout("Reset your password", `<p><a href="${esc(link)}" style="background:#0f172a;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:700">Choose a new password</a></p>
        <p style="font-size:12px;color:#64748b">This link expires in 1 hour.</p>`),
    };
  },
  alreadyRegistered(to: string, loginLink: string): EmailMessage {
    return {
      to,
      subject: "Someone tried to sign up with your email",
      text: `An account already exists for this email. Sign in: ${loginLink}`,
      html: layout("You already have an account", `<p>Someone (hopefully you) tried to create a ThaliFit account with this email. You can <a href="${esc(loginLink)}">sign in here</a> or reset your password.</p>`),
    };
  },
};
