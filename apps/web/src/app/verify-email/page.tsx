"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { AuthShell } from "@/components/AuthShell";
import { nextPath } from "@/components/ConsentLine";
import { Alert, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import type { User } from "@/lib/types";

function Inner() {
  const { t } = useI18n();
  const params = useSearchParams();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // StrictMode double-invoke: tokens are single-use
    started.current = true;
    const token = params.get("token");
    if (!token) return setError("Missing verification token.");
    api<{ user: User }>("/v1/auth/verify-email", { method: "POST", body: { token }, noRefresh: true })
      .then((r) => router.replace(nextPath(r.user, null)))
      .catch((e) => setError(errorMessage(e)));
  }, [params, router]);

  return (
    <AuthShell title={t("auth.verifying")}>
      {error ? (
        <div className="space-y-4">
          <Alert tone="error">{error}</Alert>
          <Link href="/login" className="block text-center text-sm font-bold text-brand-700">
            {t("auth.signIn")}
          </Link>
        </div>
      ) : (
        <div className="flex justify-center py-6 text-brand-600">
          <Spinner className="h-8 w-8" />
        </div>
      )}
    </AuthShell>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
