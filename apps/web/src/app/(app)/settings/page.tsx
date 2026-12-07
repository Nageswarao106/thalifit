"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ProfileSection, draftFromProfile, draftToPayload, sectionValid, type ProfileDraft, type Section } from "@/components/ProfileForm";
import { TargetsCard } from "@/components/TargetsCard";
import { Alert, Badge, Button, Card, Field, Input, Modal, PageHeader, Skeleton, useToast } from "@/components/ui";
import { api, download, errorMessage } from "@/lib/api";
import { qk, useLogout, useMe, useProfile } from "@/lib/hooks";
import { LanguageToggle, useI18n } from "@/lib/i18n";
import type { DictKey } from "@/lib/dictionary";
import type { Targets } from "@/lib/types";

const SECTIONS: { key: Section; title: DictKey }[] = [
  { key: "about", title: "onb.about" },
  { key: "goal", title: "onb.goal" },
  { key: "food", title: "onb.food" },
  { key: "workout", title: "onb.workout" },
  { key: "health", title: "onb.health" },
];

function ProfileSettings() {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const profile = useProfile();
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [open, setOpen] = useState<Section>("about");
  useEffect(() => {
    if (profile.data?.profile && me.data && !draft) setDraft(draftFromProfile(profile.data.profile, me.data.name));
  }, [profile.data, me.data, draft]);
  const save = useMutation({
    mutationFn: () => api<{ targets: Targets }>("/v1/profile", { method: "PUT", body: draftToPayload(draft!, locale) }),
    onSuccess: () => {
      toast(t("set.saved"));
      void qc.invalidateQueries({ queryKey: qk.profile });
      void qc.invalidateQueries({ queryKey: qk.me });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  if (!draft) return <Skeleton className="h-64" />;
  const valid = SECTIONS.every((s) => sectionValid(draft, s.key));
  const ov = draft.targetOverrides;
  return (
    <div className="space-y-4">
      {profile.data?.targets && (
        <Card className="p-5">
          <h2 className="mb-4 font-bold text-slate-900">{t("tg.yourTargets")}</h2>
          <TargetsCard targets={profile.data.targets} />
        </Card>
      )}
      <Card className="divide-y divide-slate-100">
        {SECTIONS.map((s) => (
          <div key={s.key}>
            <button className="flex w-full items-center justify-between px-5 py-4 text-left" aria-expanded={open === s.key} onClick={() => setOpen(s.key)}>
              <span className="font-bold text-slate-900">{t(s.title)}</span>
              <span className="text-slate-400">{open === s.key ? "−" : "+"}</span>
            </button>
            {open === s.key && (
              <div className="px-5 pb-5">
                <ProfileSection section={s.key} draft={draft} onChange={setDraft} />
              </div>
            )}
          </div>
        ))}
        <div className="px-5 py-4">
          <h3 className="font-bold text-slate-900">{t("set.targets")}</h3>
          <p className="mb-3 mt-1 text-xs text-slate-500">{t("set.targetsHint")}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {(
              [
                ["calories", `${t("common.calories")} (kcal)`],
                ["protein", `${t("common.protein")} (g)`],
                ["fiber", `${t("common.fiber")} (g)`],
                ["waterMl", `${t("common.water")} (ml)`],
              ] as const
            ).map(([k, label]) => (
              <Field key={k} label={label} htmlFor={`ov-${k}`}>
                <Input id={`ov-${k}`} inputMode="numeric" value={ov[k]} placeholder="auto" onChange={(e) => setDraft({ ...draft, targetOverrides: { ...ov, [k]: e.target.value.replace(/\D/g, "") } })} />
              </Field>
            ))}
          </div>
        </div>
        <div className="flex justify-end px-5 py-4">
          <Button loading={save.isPending} disabled={!valid} onClick={() => save.mutate()}>
            {t("common.save")}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function SecuritySettings() {
  const { t } = useI18n();
  const toast = useToast();
  const qc = useQueryClient();
  const me = useMe();
  const logout = useLogout();
  const sessions = useQuery({
    queryKey: qk.sessions,
    queryFn: () => api<{ sessions: { id: string; userAgent: string; ip: string; lastUsedAt: string; current: boolean }[] }>("/v1/auth/sessions").then((r) => r.sessions),
  });
  const [pw, setPw] = useState({ currentPassword: "", newPassword: "" });
  const change = useMutation({
    mutationFn: () => api("/v1/auth/password/change", { method: "POST", body: pw }),
    onSuccess: () => {
      setPw({ currentPassword: "", newPassword: "" });
      toast("✓ " + t("set.changePassword"));
      void qc.invalidateQueries({ queryKey: qk.sessions });
    },
    onError: (e) => toast(errorMessage(e), "error"),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/v1/auth/sessions/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: qk.sessions }),
  });
  const all = useMutation({
    mutationFn: () => api("/v1/auth/logout-all", { method: "POST" }),
    onSettled: () => (window.location.href = "/login"),
  });
  const device = (ua: string) => {
    const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
    const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
    return `${br} · ${os}`;
  };
  return (
    <Card className="space-y-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-bold text-slate-900">{t("common.language")}</h2>
        <LanguageToggle />
      </div>
      {me.data?.email && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            change.mutate();
          }}
        >
          <h2 className="font-bold text-slate-900">{t("set.changePassword")}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {me.data.hasPassword && (
              <Field label={t("set.currentPassword")} htmlFor="cp">
                <Input id="cp" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
              </Field>
            )}
            <Field label={t("auth.newPassword")} htmlFor="np" hint={t("auth.passwordHint")}>
              <Input id="np" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            </Field>
          </div>
          <Button type="submit" variant="dark" size="sm" loading={change.isPending} disabled={pw.newPassword.length < 10}>
            {t("set.changePassword")}
          </Button>
        </form>
      )}
      <div>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold text-slate-900">{t("set.sessions")}</h2>
          <Button size="sm" variant="ghost" loading={all.isPending} onClick={() => all.mutate()}>
            {t("set.signOutAll")}
          </Button>
        </div>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
          {sessions.data?.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
              <div>
                <p className="font-semibold text-slate-800">
                  {device(s.userAgent ?? "")} {s.current && <Badge tone="green">{t("set.thisDevice")}</Badge>}
                </p>
                <p className="text-xs text-slate-500">
                  {s.ip} · {new Date(s.lastUsedAt).toLocaleString("en-IN")}
                </p>
              </div>
              {s.current ? (
                <Button size="sm" variant="ghost" onClick={() => logout.mutate()}>
                  {t("common.signOut")}
                </Button>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)}>
                  {t("set.revoke")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

function DataSettings() {
  const { t } = useI18n();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const del = useMutation({
    mutationFn: () => api("/v1/account", { method: "DELETE", body: { confirm } }),
    onSuccess: () => (window.location.href = "/"),
    onError: (e) => toast(errorMessage(e), "error"),
  });
  return (
    <Card className="space-y-4 p-5">
      <h2 className="font-bold text-slate-900">{t("set.data")}</h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => download("/v1/account/export", "thalifit-my-data.json").catch((e) => toast(errorMessage(e), "error"))}>
          ⬇ {t("set.export")}
        </Button>
        <Button variant="danger" onClick={() => setOpen(true)}>
          {t("set.deleteAccount")}
        </Button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title={t("set.deleteAccount")}>
        <div className="space-y-4">
          <Alert tone="error">{t("set.deleteWarn")}</Alert>
          <Input aria-label="Type DELETE" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" />
          <Button variant="danger" className="w-full" disabled={confirm !== "DELETE"} loading={del.isPending} onClick={() => del.mutate()}>
            {t("set.deleteAccount")}
          </Button>
        </div>
      </Modal>
    </Card>
  );
}

export default function SettingsPage() {
  const { t } = useI18n();
  return (
    <div className="space-y-6">
      <PageHeader title={t("set.title")} />
      <section aria-labelledby="s1">
        <h2 id="s1" className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
          {t("set.profile")}
        </h2>
        <ProfileSettings />
      </section>
      <section aria-labelledby="s2">
        <h2 id="s2" className="mb-3 text-sm font-bold uppercase tracking-wide text-slate-500">
          {t("set.security")}
        </h2>
        <SecuritySettings />
      </section>
      <DataSettings />
    </div>
  );
}
