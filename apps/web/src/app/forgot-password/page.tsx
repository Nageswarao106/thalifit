"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { AuthShell } from "@/components/AuthShell";
import { Alert, Button, Field, Input } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";

export default function ForgotPasswordPage() {
  const { t } = useI18n();
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setState("busy");
    setError(null);
    try {
      await api("/v1/auth/password/forgot", { method: "POST", body: { email }, noRefresh: true });
      setState("sent");
    } catch (err) {
      setError(errorMessage(err));
      setState("idle");
    }
  }

  return (
    <AuthShell title={t("auth.resetTitle")} footer={<Link href="/login" className="font-bold text-brand-700">{t("auth.signIn")}</Link>}>
      {state === "sent" ? (
        <Alert tone="success">{t("auth.resetSent")}</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <Field label={t("auth.email")} htmlFor="email">
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" className="w-full" loading={state === "busy"} disabled={!email}>
            {t("auth.resetSend")}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
