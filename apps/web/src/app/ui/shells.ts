import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  PLATFORM_ID,
  effect,
  inject,
  input,
  model,
  output,
  viewChild,
} from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from "@angular/router";
import { errorMessage } from "../core/api";
import { Data } from "../core/data";
import { I18n } from "../core/i18n";
import { LanguageToggle, Logo, Spinner } from "./basics";

@Component({
  selector: "tf-auth-shell",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Logo, LanguageToggle],
  template: `<div class="flex min-h-screen flex-col">
    <header class="mx-auto flex w-full max-w-md items-center justify-between px-4 py-5">
      <tf-logo />
      <tf-lang />
    </header>
    <main class="mx-auto w-full max-w-md flex-1 px-4 pb-10">
      <div class="card p-6 sm:p-8">
        <h1 class="mb-6 text-2xl font-black tracking-tight text-white">{{ title() }}</h1>
        <ng-content />
      </div>
      <div class="mt-6 text-center text-sm text-slate-400"><ng-content select="[footer]" /></div>
    </main>
  </div>`,
})
export class AuthShell {
  readonly title = input("");
}

@Component({
  selector: "tf-legal",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Logo, RouterLink],
  template: `<div class="min-h-screen">
    <header class="mx-auto flex max-w-3xl items-center justify-between px-4 py-5">
      <tf-logo />
      <a routerLink="/" class="text-sm font-semibold text-slate-300 hover:text-white">← Home</a>
    </header>
    <main class="mx-auto max-w-3xl px-4 pb-16">
      <div class="card p-6 sm:p-10">
        <h1 class="text-3xl font-black text-white">{{ title() }}</h1>
        <p class="mt-1 text-sm text-slate-400">Last updated: {{ updated() }}</p>
        <div class="prose-legal mt-8 space-y-5 text-[15px] leading-relaxed text-slate-300"><ng-content /></div>
      </div>
    </main>
  </div>`,
})
export class LegalPage {
  readonly title = input("");
  readonly updated = input("");
}

@Component({
  selector: "tf-consent",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `<label class="flex cursor-pointer items-start gap-3 text-sm text-slate-300">
    <input type="checkbox" class="check" [checked]="checked()" (change)="checked.set($any($event.target).checked)" />
    <span>
      {{ i18n.t("auth.consent") }}
      <a routerLink="/terms" target="_blank" class="font-semibold text-gold-300 underline">{{ i18n.t("auth.terms") }}</a>
      {{ i18n.t("auth.and") }}
      <a routerLink="/privacy" target="_blank" class="font-semibold text-gold-300 underline">{{ i18n.t("auth.privacy") }}</a>.
    </span>
  </label>`,
})
export class ConsentLine {
  readonly checked = model(false);
  protected readonly i18n = inject(I18n);
}

interface GoogleId {
  accounts: {
    id: {
      initialize(cfg: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string }): void;
      renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
    };
  };
}

/** Google Identity Services button; only shown when the backend has a client ID configured. */
@Component({
  selector: "tf-google",
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div #box class="flex min-h-[44px] justify-center"></div>`,
})
export class GoogleButton {
  readonly clientId = input.required<string>();
  readonly text = input("continue_with");
  readonly credential = output<string>();
  private readonly box = viewChild.required<ElementRef<HTMLDivElement>>("box");
  private readonly doc = inject(DOCUMENT);
  private readonly i18n = inject(I18n);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));

  constructor() {
    effect((onCleanup) => {
      if (!this.browser) return;
      const clientId = this.clientId();
      const text = this.text();
      const locale = this.i18n.locale();
      const win = this.doc.defaultView as (Window & { google?: GoogleId }) | null;
      const render = () => {
        const g = win?.google;
        const el = this.box().nativeElement;
        if (!g) return;
        g.accounts.id.initialize({ client_id: clientId, callback: (r) => this.credential.emit(r.credential), ux_mode: "popup" });
        el.innerHTML = "";
        g.accounts.id.renderButton(el, { theme: "filled_black", size: "large", width: 320, text, shape: "pill", locale });
      };
      if (win?.google) return render();
      const existing = this.doc.querySelector<HTMLScriptElement>("script[data-gis]");
      const s = existing ?? Object.assign(this.doc.createElement("script"), { src: "https://accounts.google.com/gsi/client", async: true, defer: true });
      s.dataset["gis"] = "1";
      s.addEventListener("load", render);
      if (!existing) this.doc.head.appendChild(s);
      onCleanup(() => s.removeEventListener("load", render));
    });
  }
}

const NAV = [
  { href: "/dashboard", label: "nav.dashboard", icon: "M3 12l9-9 9 9M5 10v10h14V10", mobile: true },
  { href: "/plan", label: "nav.plan", icon: "M4 5h16M4 12h16M4 19h10", mobile: true },
  { href: "/diary", label: "nav.diary", icon: "M6 3h12v18H6zM9 7h6M9 11h6M9 15h4", mobile: true },
  { href: "/workouts", label: "nav.workouts", icon: "M4 12h2m12 0h2M7 8v8m10-8v8M7 12h10", mobile: true },
  { href: "/progress", label: "nav.progress", icon: "M4 19l5-6 4 3 7-9", mobile: true },
  { href: "/foods", label: "nav.foods", icon: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4-4", mobile: false },
];
const GEAR =
  "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z";

/** Signed-in layout: top navigation on desktop, bottom tab bar on phones. */
@Component({
  selector: "tf-app-shell",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Logo, LanguageToggle, Spinner],
  template: `@if (me.error() && !me.data()) {
      <div class="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
        <p class="text-sm text-slate-300">{{ errorText() }}</p>
        <button type="button" class="btn btn-gold" (click)="me.refetch()">{{ i18n.t("common.retry") }}</button>
      </div>
    } @else if (me.isLoading() || !me.data()?.onboarded) {
      <div class="flex min-h-screen items-center justify-center text-gold-400"><tf-spinner size="h-8 w-8" /></div>
    } @else {
      <header class="no-print sticky top-0 z-30 border-b border-gold-500/20 bg-navy-950/85 backdrop-blur-md">
        <div class="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <tf-logo href="/dashboard" />
          <nav class="hidden items-center gap-0.5 lg:flex" aria-label="Main">
            @for (n of nav; track n.href) {
              <a
                [routerLink]="n.href"
                routerLinkActive="bg-gradient-to-br from-gold-300 to-gold-600 text-navy-950! shadow-glow"
                ariaCurrentWhenActive="page"
                class="flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold whitespace-nowrap text-slate-300 transition hover:bg-white/5 hover:text-white"
              >
                <svg class="hidden h-4 w-4 xl:block" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="n.icon" /></svg>
                {{ i18n.t(n.label) }}
              </a>
            }
          </nav>
          <div class="flex items-center gap-2">
            <tf-lang />
            <a routerLink="/settings" routerLinkActive="border-gold-400! text-gold-300!" [attr.aria-label]="i18n.t('nav.settings')" class="rounded-xl border border-white/10 p-2 text-slate-300 hover:text-white">
              <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="gear" /></svg>
            </a>
            <button type="button" (click)="data.logout()" class="btn btn-dark btn-sm hidden whitespace-nowrap sm:inline-flex" [title]="me.data()?.email ?? ''">{{ i18n.t("common.signOut") }}</button>
          </div>
        </div>
      </header>

      <main class="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:px-6 lg:pb-12">
        <router-outlet />
      </main>

      <nav class="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-gold-500/20 bg-navy-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden" aria-label="Main">
        @for (n of nav; track n.href) {
          <a [routerLink]="n.href" routerLinkActive="text-gold-300!" ariaCurrentWhenActive="page" class="flex flex-col items-center gap-0.5 py-2 text-[10px] font-bold text-slate-400">
            <svg class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="n.icon" /></svg>
            <span class="max-w-full truncate px-1">{{ i18n.t(n.label) }}</span>
          </a>
        }
      </nav>
    }`,
})
export class AppShell {
  protected readonly i18n = inject(I18n);
  protected readonly data = inject(Data);
  protected readonly nav = NAV;
  protected readonly gear = GEAR;
  protected readonly me = this.data.me();
  private readonly router = inject(Router);
  protected readonly errorText = () => errorMessage(this.me.error());

  constructor() {
    effect(() => {
      const u = this.me.data();
      if (u && !u.onboarded) void this.router.navigateByUrl("/onboarding", { replaceUrl: true });
    });
  }
}
