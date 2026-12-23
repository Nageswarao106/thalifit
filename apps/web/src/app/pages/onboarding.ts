import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from "@angular/core";
import { Router } from "@angular/router";
import { api, errorMessage, fieldErrors } from "../core/api";
import { Data } from "../core/data";
import { I18n } from "../core/i18n";
import type { Targets } from "../core/types";
import { LanguageToggle, Logo, Spinner } from "../ui/basics";
import { TargetsCard } from "../ui/food";
import { ProfileSection, SECTIONS, draftToPayload, emptyDraft, sectionValid, type ProfileDraft } from "../ui/profile";

@Component({
  selector: "tf-onboarding",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Logo, LanguageToggle, Spinner, TargetsCard, ProfileSection],
  template: `<div class="min-h-screen">
    <header class="mx-auto flex max-w-2xl items-center justify-between px-4 py-5">
      <tf-logo href="/onboarding" />
      <tf-lang />
    </header>
    <main class="mx-auto max-w-2xl px-4 pb-16">
      @if (phase() === "result" || phase() === "building") {
        <section class="card p-6 sm:p-8">
          <p class="eyebrow">ThaliFit</p>
          <h1 class="mt-1 text-2xl font-black text-white">{{ i18n.t("tg.yourTargets") }}</h1>
          <p class="mb-6 text-sm text-slate-400">{{ draft().name }}</p>
          @if (targets(); as tg) {
            <tf-targets [targets]="tg" />
          }
          @if (error()) {
            <div class="alert alert-error mt-4" role="alert">{{ error() }}</div>
          }
          <div class="mt-8 flex items-center justify-between gap-3">
            <button type="button" class="btn btn-ghost" (click)="phase.set('form')" [disabled]="phase() === 'building'">{{ i18n.t("common.back") }}</button>
            <button type="button" class="btn btn-gold btn-lg" (click)="build()" [disabled]="phase() === 'building'">
              @if (phase() === "building") {
                <tf-spinner size="h-4 w-4" /> {{ i18n.t("onb.building") }}
              } @else {
                {{ i18n.t("onb.finish") }}
              }
            </button>
          </div>
        </section>
      } @else {
        <section class="card p-6 sm:p-8">
          <p class="eyebrow">{{ i18n.t("onb.step") }} {{ step() + 1 }} / {{ sections.length }}</p>
          <h1 class="mt-1 text-2xl font-black text-white">{{ step() === 0 ? i18n.t("onb.title") : i18n.t(current().title) }}</h1>
          <div class="mt-4 grid grid-cols-5 gap-1.5" aria-hidden="true">
            @for (s of sections; track s.key; let i = $index) {
              <span class="h-1.5 rounded-full" [class]="i <= step() ? 'bg-gradient-to-r from-gold-300 to-gold-600' : 'bg-white/10'"></span>
            }
          </div>
          <div class="mt-6">
            @if (error() && last()) {
              <div class="alert alert-error mb-4" role="alert">{{ error() }}</div>
            }
            <tf-profile-section [section]="current().key" [(draft)]="draft" [errors]="errors()" />
          </div>
          <div class="mt-8 flex items-center justify-between gap-3">
            <button type="button" class="btn btn-ghost" (click)="step.set(step() - 1)" [disabled]="step() === 0">{{ i18n.t("common.back") }}</button>
            <button type="button" class="btn btn-gold btn-lg" [disabled]="!valid() || phase() === 'saving'" (click)="last() ? save() : step.set(step() + 1)">
              @if (phase() === "saving") {
                <tf-spinner size="h-4 w-4" />
              }
              {{ last() ? i18n.t("tg.yourTargets") : i18n.t("common.continue") }}
            </button>
          </div>
        </section>
      }
    </main>
  </div>`,
})
export class OnboardingPage {
  protected readonly i18n = inject(I18n);
  private readonly data = inject(Data);
  private readonly router = inject(Router);
  private readonly me = this.data.me();
  protected readonly sections = SECTIONS;
  protected readonly step = signal(0);
  protected readonly draft = signal<ProfileDraft>(emptyDraft());
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly error = signal<string | null>(null);
  protected readonly phase = signal<"form" | "saving" | "result" | "building">("form");
  protected readonly targets = signal<Targets | null>(null);
  protected readonly current = computed(() => SECTIONS[this.step()]!);
  protected readonly last = computed(() => this.step() === SECTIONS.length - 1);
  protected readonly valid = computed(() => sectionValid(this.draft(), this.current().key));

  constructor() {
    effect(() => {
      const name = this.me.data()?.name;
      if (name && !untracked(this.draft).name) this.draft.update((d) => ({ ...d, name }));
    });
  }

  protected async save() {
    this.phase.set("saving");
    this.error.set(null);
    this.errors.set({});
    try {
      const r = await api<{ targets: Targets }>("/v1/profile", { method: "PUT", body: draftToPayload(this.draft(), this.i18n.locale()) });
      this.targets.set(r.targets);
      this.phase.set("result");
      void this.data.qc.invalidate();
    } catch (e) {
      const fe = fieldErrors(e);
      this.errors.set(fe);
      this.error.set(errorMessage(e));
      if (Object.keys(fe).some((k) => ["name", "sex", "dateOfBirth", "heightCm", "weightKg"].includes(k))) this.step.set(0);
      this.phase.set("form");
    }
  }

  protected async build() {
    this.phase.set("building");
    try {
      await Promise.all([api("/v1/plans/generate", { method: "POST", body: {} }), api("/v1/workouts/generate", { method: "POST" })]);
      await this.data.qc.invalidate();
      void this.router.navigateByUrl("/dashboard", { replaceUrl: true });
    } catch (e) {
      this.error.set(errorMessage(e));
      this.phase.set("result");
    }
  }
}
