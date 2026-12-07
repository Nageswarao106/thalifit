"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/Logo";
import { ProfileSection, draftToPayload, emptyDraft, sectionValid, type ProfileDraft, type Section } from "@/components/ProfileForm";
import { TargetsCard } from "@/components/TargetsCard";
import { Alert, Button, Card, Spinner } from "@/components/ui";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Targets } from "@/lib/types";

const STEPS: { key: Section; title: DictKey }[] = [
  { key: "about", title: "onb.about" },
  { key: "goal", title: "onb.goal" },
  { key: "food", title: "onb.food" },
  { key: "workout", title: "onb.workout" },
  { key: "health", title: "onb.health" },
];

export default function OnboardingPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ProfileDraft>(emptyDraft());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"form" | "saving" | "result" | "building">("form");
  const [targets, setTargets] = useState<Targets | null>(null);

  useEffect(() => {
    if (me.data?.name && !draft.name) setDraft((d) => ({ ...d, name: me.data.name }));
  }, [me.data, draft.name]);

  const current = STEPS[step]!;
  const last = step === STEPS.length - 1;

  async function save() {
    setPhase("saving");
    setError(null);
    setErrors({});
    try {
      const r = await api<{ targets: Targets }>("/v1/profile", { method: "PUT", body: draftToPayload(draft, locale) });
      setTargets(r.targets);
      setPhase("result");
      void qc.invalidateQueries();
    } catch (e) {
      const fe = fieldErrors(e);
      setErrors(fe);
      setError(errorMessage(e));
      const firstBad = STEPS.findIndex((s) => Object.keys(fe).some((k) => (s.key === "about" ? ["name", "sex", "dateOfBirth", "heightCm", "weightKg"].includes(k) : false)));
      if (firstBad >= 0) setStep(firstBad);
      setPhase("form");
    }
  }

  async function build() {
    setPhase("building");
    try {
      await Promise.all([api("/v1/plans/generate", { method: "POST", body: {} }), api("/v1/workouts/generate", { method: "POST" })]);
      await qc.invalidateQueries();
      router.replace("/dashboard");
    } catch (e) {
      setError(errorMessage(e));
      setPhase("result");
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-100 via-white to-brand-50">
      <header className="mx-auto flex max-w-2xl items-center justify-between px-4 py-5">
        <Logo href="/onboarding" />
        <LanguageToggle />
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-16">
        {phase === "result" || phase === "building" ? (
          <Card className="p-6 sm:p-8">
            <h1 className="mb-1 text-2xl font-extrabold text-slate-900">{t("tg.yourTargets")}</h1>
            <p className="mb-6 text-sm text-slate-500">{draft.name}</p>
            {targets && <TargetsCard targets={targets} />}
            {error && <div className="mt-4"><Alert tone="error">{error}</Alert></div>}
            <div className="mt-8 flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => setPhase("form")} disabled={phase === "building"}>
                {t("common.back")}
              </Button>
              <Button size="lg" onClick={() => void build()} loading={phase === "building"}>
                {phase === "building" ? t("onb.building") : t("onb.finish")}
              </Button>
            </div>
          </Card>
        ) : (
          <Card className="p-6 sm:p-8">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              {t("onb.step")} {step + 1} / {STEPS.length}
            </p>
            <h1 className="mt-1 text-2xl font-extrabold text-slate-900">{step === 0 ? t("onb.title") : t(current.title)}</h1>
            <div className="mt-4 grid grid-cols-5 gap-1.5" aria-hidden>
              {STEPS.map((s, i) => (
                <span key={s.key} className={`h-1.5 rounded-full ${i <= step ? "bg-brand-500" : "bg-slate-200"}`} />
              ))}
            </div>
            <div className="mt-6">
              {error && step === STEPS.length - 1 && <div className="mb-4"><Alert tone="error">{error}</Alert></div>}
              <ProfileSection section={current.key} draft={draft} onChange={setDraft} errors={errors} />
            </div>
            <div className="mt-8 flex items-center justify-between gap-3">
              <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0}>
                {t("common.back")}
              </Button>
              <Button
                size="lg"
                disabled={!sectionValid(draft, current.key) || phase === "saving"}
                onClick={() => (last ? void save() : setStep((s) => s + 1))}
              >
                {phase === "saving" ? <Spinner className="h-4 w-4" /> : null}
                {last ? t("tg.yourTargets") : t("common.continue")}
              </Button>
            </div>
          </Card>
        )}
      </main>
    </div>
  );
}
