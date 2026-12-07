"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { ConsentLine, nextPath } from "@/components/ConsentLine";
import { GoogleButton } from "@/components/GoogleButton";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { useAuthConfig } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { User } from "@/lib/types";

function strength(p: string): number {
  let s = 0;
  if (p.length >= 10) s++;
  if (p.length >= 14) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(4, s);
}

export default function SignupPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const cfg = useAuthConfig();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await api("/v1/auth/signup", { method: "POST", body: { name, email, password, locale, acceptTerms: consent, ageConfirmed18: consent }, noRefresh: true });
      setSent(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function google(idToken: string) {
    setError(null);
    try {
      const r = await api<{ user: User }>("/v1/auth/google", { method: "POST", body: { idToken, acceptTerms: consent, ageConfirmed18: consent }, noRefresh: true });
      router.replace(nextPath(r.user, null));
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  if (sent) {
    return (
      <AuthShell title={t("auth.checkEmail")}>
        <div className="space-y-4 text-center">
          <div className="text-5xl" aria-hidden>
            📬
          </div>
          <p className="text-sm text-slate-600">{t("auth.checkEmailBody")}</p>
          <p className="text-sm font-bold text-slate-900">{email}</p>
          <Button variant="secondary" className="w-full" onClick={() => api("/v1/auth/resend-verification", { method: "POST", body: { email }, noRefresh: true }).catch(() => undefined)}>
            {t("auth.resendVerification")}
          </Button>
        </div>
      </AuthShell>
    );
  }

  const s = strength(password);
  return (
    <AuthShell
      title={t("auth.createTitle")}
      footer={
        <>
          {t("auth.haveAccount")}{" "}
          <Link href="/login" className="font-bold text-brand-700 hover:underline">
            {t("auth.signIn")}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && Object.keys(errors).length === 0 && <Alert tone="error">{error}</Alert>}
        <Field label={t("auth.name")} htmlFor="name" error={errors.name}>
          <Input id="name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
        </Field>
        <Field label={t("auth.email")} htmlFor="email" error={errors.email}>
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} invalid={!!errors.email} />
        </Field>
        <Field label={t("auth.password")} htmlFor="password" hint={t("auth.passwordHint")} error={errors.password}>
          <Input id="password" type="password" autoComplete="new-password" required minLength={10} maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} invalid={!!errors.password} />
          {password && (
            <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden>
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`h-1.5 rounded-full ${i < s ? (s >= 3 ? "bg-brand-500" : "bg-amber-400") : "bg-slate-200"}`} />
              ))}
            </div>
          )}
        </Field>
        <ConsentLine checked={consent} onChange={setConsent} />
        {(errors.acceptTerms || errors.ageConfirmed18) && <p className="text-xs font-medium text-rose-600">{errors.acceptTerms ?? errors.ageConfirmed18}</p>}
        <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!consent}>
          {t("auth.signUp")}
        </Button>
        {cfg.data?.googleClientId && (
          <>
            <div className="flex items-center gap-3 text-xs text-slate-400">
              <span className="h-px flex-1 bg-slate-200" /> {t("auth.or")} <span className="h-px flex-1 bg-slate-200" />
            </div>
            <GoogleButton clientId={cfg.data.googleClientId} onCredential={(c) => void google(c)} text="signup_with" locale={locale} />
          </>
        )}
      </form>
    </AuthShell>
  );
}
