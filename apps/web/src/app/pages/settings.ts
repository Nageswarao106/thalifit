import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { api, download, errorMessage } from "../core/api";
import { Data, qk } from "../core/data";
import { deviceLabel } from "../core/helpers";
import { I18n } from "../core/i18n";
import { Toasts } from "../core/toast";
import type { Targets } from "../core/types";
import { LanguageToggle, Modal, Spinner } from "../ui/basics";
import { TargetsCard } from "../ui/food";
import { ProfileSection, SECTIONS, draftFromProfile, draftToPayload, sectionValid, type ProfileDraft, type Section } from "../ui/profile";

@Component({
  selector: "tf-settings",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LanguageToggle, Modal, Spinner, TargetsCard, ProfileSection],
  template: `
    <h1 class="mb-6 text-3xl font-black tracking-tight text-white">{{ i18n.t("set.title") }}</h1>

    <!-- Profile -->
    <section aria-labelledby="s1" class="space-y-4">
      <h2 id="s1" class="eyebrow">{{ i18n.t("set.profile") }}</h2>
      @if (profile.data()?.targets; as tg) {
        <div class="card p-5">
          <h3 class="mb-4 font-extrabold text-white">{{ i18n.t("tg.yourTargets") }}</h3>
          <tf-targets [targets]="tg" />
        </div>
      }
      @if (draft(); as d) {
        <div class="card divide-y divide-white/[0.06]">
          @for (s of sections; track s.key) {
            <div>
              <button type="button" class="flex w-full items-center justify-between px-5 py-4 text-left" [attr.aria-expanded]="open() === s.key" (click)="open.set(s.key)">
                <span class="font-extrabold text-white">{{ i18n.t(s.title) }}</span>
                <span class="text-gold-300">{{ open() === s.key ? "−" : "+" }}</span>
              </button>
              @if (open() === s.key) {
                <div class="px-5 pb-5"><tf-profile-section [section]="s.key" [draft]="d" (draftChange)="draft.set($event)" /></div>
              }
            </div>
          }
          <div class="px-5 py-4">
            <h3 class="font-extrabold text-white">{{ i18n.t("set.targets") }}</h3>
            <p class="mt-1 mb-3 text-xs text-slate-400">{{ i18n.t("set.targetsHint") }}</p>
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
              @for (o of overrides(); track o.k) {
                <div>
                  <label class="label" [for]="'ov-' + o.k">{{ o.label }}</label>
                  <input [id]="'ov-' + o.k" class="input" inputmode="numeric" placeholder="auto" [value]="d.targetOverrides[o.k]" (input)="setOverride(o.k, $any($event.target).value)" />
                </div>
              }
            </div>
          </div>
          <div class="flex justify-end px-5 py-4">
            <button type="button" class="btn btn-gold" [disabled]="saving() || !valid()" (click)="saveProfile()">
              @if (saving()) {
                <tf-spinner size="h-4 w-4" />
              }
              {{ i18n.t("common.save") }}
            </button>
          </div>
        </div>
      } @else {
        <div class="skeleton h-64"></div>
      }
    </section>

    <!-- Security -->
    <section aria-labelledby="s2" class="mt-8 space-y-4">
      <h2 id="s2" class="eyebrow">{{ i18n.t("set.security") }}</h2>
      <div class="card space-y-6 p-5">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h3 class="font-extrabold text-white">{{ i18n.t("common.language") }}</h3>
          <tf-lang />
        </div>
        @if (me.data()?.email) {
          <form class="space-y-3" (submit)="$event.preventDefault(); changePassword()">
            <h3 class="font-extrabold text-white">{{ i18n.t("set.changePassword") }}</h3>
            <div class="grid gap-3 sm:grid-cols-2">
              @if (me.data()?.hasPassword) {
                <div>
                  <label class="label" for="cp">{{ i18n.t("set.currentPassword") }}</label>
                  <input id="cp" class="input" type="password" autocomplete="current-password" [value]="pw().currentPassword" (input)="setPw('currentPassword', $any($event.target).value)" />
                </div>
              }
              <div>
                <label class="label" for="np">{{ i18n.t("auth.newPassword") }}</label>
                <input id="np" class="input" type="password" autocomplete="new-password" [value]="pw().newPassword" (input)="setPw('newPassword', $any($event.target).value)" />
                <p class="hint">{{ i18n.t("auth.passwordHint") }}</p>
              </div>
            </div>
            <button type="submit" class="btn btn-dark btn-sm" [disabled]="changing() || pw().newPassword.length < 10">
              @if (changing()) {
                <tf-spinner size="h-4 w-4" />
              }
              {{ i18n.t("set.changePassword") }}
            </button>
          </form>
        }
        <div>
          <div class="mb-2 flex items-center justify-between">
            <h3 class="font-extrabold text-white">{{ i18n.t("set.sessions") }}</h3>
            <button type="button" class="btn btn-ghost btn-sm" (click)="signOutAll()">{{ i18n.t("set.signOutAll") }}</button>
          </div>
          <ul class="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08]">
            @for (s of sessions.data() ?? []; track s.id) {
              <li class="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                <div>
                  <p class="font-bold text-slate-100">
                    {{ device(s.userAgent ?? "") }}
                    @if (s.current) {
                      <span class="badge badge-green ml-1">{{ i18n.t("set.thisDevice") }}</span>
                    }
                  </p>
                  <p class="text-xs text-slate-400">{{ s.ip }} · {{ when(s.lastUsedAt) }}</p>
                </div>
                @if (s.current) {
                  <button type="button" class="btn btn-ghost btn-sm" (click)="data.logout()">{{ i18n.t("common.signOut") }}</button>
                } @else {
                  <button type="button" class="btn btn-ghost btn-sm" (click)="revoke(s.id)">{{ i18n.t("set.revoke") }}</button>
                }
              </li>
            }
          </ul>
        </div>
      </div>
    </section>

    <!-- Data -->
    <section class="card mt-8 space-y-4 p-5">
      <h2 class="font-extrabold text-white">{{ i18n.t("set.data") }}</h2>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="btn btn-dark" (click)="exportData()">⬇ {{ i18n.t("set.export") }}</button>
        <button type="button" class="btn btn-danger" (click)="deleting.set(true)">{{ i18n.t("set.deleteAccount") }}</button>
      </div>
    </section>

    <tf-modal [open]="deleting()" [title]="i18n.t('set.deleteAccount')" (closed)="deleting.set(false)">
      <div class="space-y-4">
        <div class="alert alert-error">{{ i18n.t("set.deleteWarn") }}</div>
        <input class="input" aria-label="Type DELETE" placeholder="DELETE" [value]="confirm()" (input)="confirm.set($any($event.target).value)" />
        <button type="button" class="btn btn-danger w-full" [disabled]="confirm() !== 'DELETE' || removing()" (click)="deleteAccount()">
          @if (removing()) {
            <tf-spinner size="h-4 w-4" />
          }
          {{ i18n.t("set.deleteAccount") }}
        </button>
      </div>
    </tf-modal>
  `,
})
export class SettingsPage {
  protected readonly i18n = inject(I18n);
  protected readonly data = inject(Data);
  private readonly toasts = inject(Toasts);
  protected readonly me = this.data.me();
  protected readonly profile = this.data.profile();
  protected readonly sessions = this.data.sessions();
  protected readonly sections = SECTIONS;
  protected readonly device = deviceLabel;
  protected readonly draft = signal<ProfileDraft | null>(null);
  protected readonly open = signal<Section>("about");
  protected readonly saving = signal(false);
  protected readonly changing = signal(false);
  protected readonly removing = signal(false);
  protected readonly deleting = signal(false);
  protected readonly confirm = signal("");
  protected readonly pw = signal({ currentPassword: "", newPassword: "" });
  protected readonly valid = computed(() => {
    const d = this.draft();
    return !!d && SECTIONS.every((s) => sectionValid(d, s.key));
  });
  protected readonly overrides = computed(() => [
    { k: "calories" as const, label: `${this.i18n.t("common.calories")} (kcal)` },
    { k: "protein" as const, label: `${this.i18n.t("common.protein")} (g)` },
    { k: "fiber" as const, label: `${this.i18n.t("common.fiber")} (g)` },
    { k: "waterMl" as const, label: `${this.i18n.t("common.water")} (ml)` },
  ]);

  constructor() {
    effect(() => {
      const p = this.profile.data()?.profile;
      const u = this.me.data();
      if (p && u && !untracked(this.draft)) this.draft.set(draftFromProfile(p, u.name));
    });
  }

  protected when(iso: string) {
    return new Date(iso).toLocaleString("en-IN");
  }

  protected setOverride(k: keyof ProfileDraft["targetOverrides"], v: string) {
    this.draft.update((d) => (d ? { ...d, targetOverrides: { ...d.targetOverrides, [k]: v.replace(/\D/g, "") } } : d));
  }

  protected setPw(k: "currentPassword" | "newPassword", v: string) {
    this.pw.update((p) => ({ ...p, [k]: v }));
  }

  protected async saveProfile() {
    const d = this.draft();
    if (!d) return;
    this.saving.set(true);
    try {
      await api<{ targets: Targets }>("/v1/profile", { method: "PUT", body: draftToPayload(d, this.i18n.locale()) });
      this.toasts.show(this.i18n.t("set.saved"));
      void this.data.qc.invalidate(qk.profile);
      void this.data.qc.invalidate(qk.me);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }

  protected async changePassword() {
    this.changing.set(true);
    try {
      await api("/v1/auth/password/change", { method: "POST", body: this.pw() });
      this.pw.set({ currentPassword: "", newPassword: "" });
      this.toasts.show("✓ " + this.i18n.t("set.changePassword"));
      void this.data.qc.invalidate(qk.sessions);
    } catch (e) {
      this.toasts.error(errorMessage(e));
    } finally {
      this.changing.set(false);
    }
  }

  protected async revoke(id: string) {
    try {
      await api(`/v1/auth/sessions/${id}`, { method: "DELETE" });
    } catch (e) {
      this.toasts.error(errorMessage(e));
    }
    void this.data.qc.invalidate(qk.sessions);
  }

  protected async signOutAll() {
    try {
      await api("/v1/auth/logout-all", { method: "POST" });
    } finally {
      this.data.qc.clear();
      window.location.href = "/login";
    }
  }

  protected exportData() {
    download("/v1/account/export", "thalifit-my-data.json").catch((e) => this.toasts.error(errorMessage(e)));
  }

  protected async deleteAccount() {
    this.removing.set(true);
    try {
      await api("/v1/account", { method: "DELETE", body: { confirm: this.confirm() } });
      this.data.qc.clear();
      window.location.href = "/";
    } catch (e) {
      this.toasts.error(errorMessage(e));
      this.removing.set(false);
    }
  }
}
