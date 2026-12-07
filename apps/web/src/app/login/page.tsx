"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { ConsentLine, nextPath } from "@/components/ConsentLine";
import { GoogleButton } from "@/components/GoogleButton";
import { Alert, Button, Field, Input } from "@/components/ui";
import { ApiError, api, errorMessage } from "@/lib/api";
import { useAuthConfig } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { User } from "@/lib/types";

function LoginInner() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const cfg = useAuthConfig();
  const [tab, setTab] = useState<"email" | "phone">("email");
  const [error, setError] = useState<string | null>(params.get("expired") ? t("auth.sessionExpired") : null);
  const [notice, setNotice] = useState<string | null>(params.get("reset") ? t("auth.passwordUpdated") : null);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [consent, setConsent] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const done = (user: User) => router.replace(nextPath(user, params.get("next")));

  async function run<T>(fn: () => Promise<T>) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === "EMAIL_NOT_VERIFIED") setNeedsVerify(true);
      if (e instanceof ApiError && e.code === "OTP_COOLDOWN") setCooldown(Number((e.details as { retryAfterSec?: number })?.retryAfterSec ?? 60));
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const onEmail = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => done((await api<{ user: User }>("/v1/auth/login", { method: "POST", body: { email, password }, noRefresh: true })).user));
  };

  const sendOtp = () =>
    run(async () => {
      const r = await api<{ resendAfterSec: number }>("/v1/auth/otp/request", { method: "POST", body: { phone }, noRefresh: true });
      setOtpSent(true);
      setCooldown(r.resendAfterSec);
    });

  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    if (!otpSent) return void sendOtp();
    void run(async () =>
      done((await api<{ user: User }>("/v1/auth/otp/verify", { method: "POST", body: { phone, code, acceptTerms: consent, ageConfirmed18: consent }, noRefresh: true })).user),
    );
  };

  const onGoogle = (idToken: string) =>
    run(async () => done((await api<{ user: User }>("/v1/auth/google", { method: "POST", body: { idToken, acceptTerms: consent, ageConfirmed18: consent }, noRefresh: true })).user));

  return (
    <AuthShell
      title={t("auth.welcomeBack")}
      footer={
        <>
          {t("auth.noAccount")}{" "}
          <Link href="/signup" className="font-bold text-brand-700 hover:underline">
            {t("auth.signUp")}
          </Link>
        </>
      }
    >
      <div className="mb-5 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-semibold" role="tablist">
        {(["email", "phone"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            disabled={k === "phone" && cfg.data?.phoneOtpEnabled === false}
            onClick={() => {
              setTab(k);
              setError(null);
            }}
            className={`rounded-lg py-2 transition disabled:opacity-40 ${tab === k ? "bg-white text-slate-900 shadow" : "text-slate-500"}`}
          >
            {k === "email" ? t("auth.withEmail") : t("auth.withPhone")}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {notice && <Alert tone="success">{notice}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}
        {needsVerify && (
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => run(async () => {
              await api("/v1/auth/resend-verification", { method: "POST", body: { email }, noRefresh: true });
              setNeedsVerify(false);
              setNotice(t("auth.checkEmailBody"));
            })}
          >
            {t("auth.resendVerification")}
          </Button>
        )}

        {tab === "email" ? (
          <form onSubmit={onEmail} className="space-y-4" noValidate>
            <Field label={t("auth.email")} htmlFor="email">
              <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label={t("auth.password")} htmlFor="password">
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <div className="text-right">
              <Link href="/forgot-password" className="text-xs font-semibold text-brand-700 hover:underline">
                {t("auth.forgot")}
              </Link>
            </div>
            <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!email || !password}>
              {t("auth.signIn")}
            </Button>
          </form>
        ) : (
          <form onSubmit={onPhone} className="space-y-4" noValidate>
            <Field label={t("auth.phone")} htmlFor="phone">
              <div className="flex">
                <span className="inline-flex items-center rounded-l-xl border border-r-0 border-slate-300 bg-slate-50 px-3 text-sm font-semibold text-slate-600">+91</span>
                <Input id="phone" className="rounded-l-none" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={14} disabled={otpSent} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98765 43210" />
              </div>
            </Field>
            {otpSent && (
              <>
                <p className="text-xs text-slate-500">
                  {t("auth.otpSent")} +91 {phone}.{" "}
                  <button type="button" className="font-semibold text-brand-700" onClick={() => { setOtpSent(false); setCode(""); }}>
                    {t("auth.changeNumber")}
                  </button>
                </p>
                <Field label="OTP" htmlFor="otp">
                  <Input id="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="text-center text-lg font-bold tracking-[0.5em]" />
                </Field>
                <ConsentLine checked={consent} onChange={setConsent} />
                <div className="text-center text-xs text-slate-500">
                  {cooldown > 0 ? `${t("auth.resendIn")} ${cooldown}s` : (
                    <button type="button" className="font-semibold text-brand-700" onClick={() => void sendOtp()}>
                      {t("auth.resend")}
                    </button>
                  )}
                </div>
              </>
            )}
            <Button type="submit" className="w-full" size="lg" loading={busy} disabled={otpSent ? code.length !== 6 : phone.replace(/\D/g, "").length < 10}>
              {otpSent ? t("auth.verifyOtp") : t("auth.sendOtp")}
            </Button>
          </form>
        )}

        {cfg.data?.googleClientId && (
          <>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200" /> {t("auth.or")} <span className="h-px flex-1 bg-slate-200" />
            </div>
            <GoogleButton clientId={cfg.data.googleClientId} onCredential={(c) => void onGoogle(c)} locale={locale} />
            {tab === "email" && <ConsentLine checked={consent} onChange={setConsent} />}
          </>
        )}
      </div>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginInner />
    </Suspense>
  );
}
