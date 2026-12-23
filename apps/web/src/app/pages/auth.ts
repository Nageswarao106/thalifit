import { ChangeDetectionStrategy, Component, afterNextRender, computed, effect, inject, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { ApiError, api, errorMessage, fieldErrors } from "../core/api";
import { Data } from "../core/data";
import { I18n } from "../core/i18n";
import { passwordStrength } from "../core/helpers";
import { nextPath } from "../core/redirect";
import type { User } from "../core/types";
import { Spinner } from "../ui/basics";
import { AuthShell, ConsentLine, GoogleButton } from "../ui/shells";

const val = (e: Event) => (e.target as HTMLInputElement).value;

@Component({
  selector: "tf-login",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthShell, ConsentLine, GoogleButton, RouterLink, Spinner],
  template: `<tf-auth-shell [title]="i18n.t('auth.welcomeBack')">
    <div class="mb-5 grid grid-cols-2 rounded-xl border border-white/10 bg-navy-950/60 p-1 text-sm font-bold" role="tablist">
      @for (k of tabs; track k) {
        <button
          type="button"
          role="tab"
          [attr.aria-selected]="tab() === k"
          [disabled]="k === 'phone' && cfg.data()?.phoneOtpEnabled === false"
          (click)="tab.set(k); error.set(null)"
          class="rounded-lg py-2 transition disabled:opacity-40"
          [class]="tab() === k ? 'bg-gradient-to-br from-gold-300 to-gold-600 text-navy-950' : 'text-slate-400'"
        >
          {{ k === "email" ? i18n.t("auth.withEmail") : i18n.t("auth.withPhone") }}
        </button>
      }
    </div>

    <div class="space-y-4">
      @if (notice()) {
        <div class="alert alert-success" role="status">{{ notice() }}</div>
      }
      @if (error()) {
        <div class="alert alert-error" role="alert">{{ error() }}</div>
      }
      @if (needsVerify()) {
        <button type="button" class="btn btn-dark w-full" (click)="resend()">{{ i18n.t("auth.resendVerification") }}</button>
      }

      @if (tab() === "email") {
        <form (submit)="$event.preventDefault(); onEmail()" class="space-y-4" novalidate>
          <div>
            <label class="label" for="email">{{ i18n.t("auth.email") }}</label>
            <input id="email" class="input" type="email" autocomplete="email" required [value]="email()" (input)="email.set(val($event))" />
          </div>
          <div>
            <label class="label" for="password">{{ i18n.t("auth.password") }}</label>
            <input id="password" class="input" type="password" autocomplete="current-password" required [value]="password()" (input)="password.set(val($event))" />
          </div>
          <div class="text-right">
            <a routerLink="/forgot-password" class="text-xs font-bold text-gold-300 hover:underline">{{ i18n.t("auth.forgot") }}</a>
          </div>
          <button type="submit" class="btn btn-gold btn-lg w-full" [disabled]="busy() || !email() || !password()">
            @if (busy()) {
              <tf-spinner size="h-4 w-4" />
            }
            {{ i18n.t("auth.signIn") }}
          </button>
        </form>
      } @else {
        <form (submit)="$event.preventDefault(); onPhone()" class="space-y-4" novalidate>
          <div>
            <label class="label" for="phone">{{ i18n.t("auth.phone") }}</label>
            <div class="flex">
              <span class="inline-flex items-center rounded-l-xl border border-r-0 border-white/10 bg-navy-800 px-3 text-sm font-bold text-slate-300">+91</span>
              <input id="phone" class="input rounded-l-none" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="14" [disabled]="otpSent()" [value]="phone()" (input)="phone.set(val($event))" placeholder="98765 43210" />
            </div>
          </div>
          @if (otpSent()) {
            <p class="text-xs text-slate-400">
              {{ i18n.t("auth.otpSent") }} +91 {{ phone() }}.
              <button type="button" class="font-bold text-gold-300" (click)="otpSent.set(false); code.set('')">{{ i18n.t("auth.changeNumber") }}</button>
            </p>
            <div>
              <label class="label" for="otp">OTP</label>
              <input id="otp" class="input text-center text-lg font-bold tracking-[0.5em]" inputmode="numeric" autocomplete="one-time-code" maxlength="6" [value]="code()" (input)="code.set(digits(val($event)))" />
            </div>
            <tf-consent [(checked)]="consent" />
            <div class="text-center text-xs text-slate-400">
              @if (cooldown() > 0) {
                {{ i18n.t("auth.resendIn") }} {{ cooldown() }}s
              } @else {
                <button type="button" class="font-bold text-gold-300" (click)="sendOtp()">{{ i18n.t("auth.resend") }}</button>
              }
            </div>
          }
          <button type="submit" class="btn btn-gold btn-lg w-full" [disabled]="busy() || (otpSent() ? code().length !== 6 : digits(phone()).length < 10)">
            @if (busy()) {
              <tf-spinner size="h-4 w-4" />
            }
            {{ otpSent() ? i18n.t("auth.verifyOtp") : i18n.t("auth.sendOtp") }}
          </button>
        </form>
      }

      @if (cfg.data()?.googleClientId; as clientId) {
        <div class="flex items-center gap-3 text-xs text-slate-500"><span class="h-px flex-1 bg-white/10"></span> {{ i18n.t("auth.or") }} <span class="h-px flex-1 bg-white/10"></span></div>
        <tf-google [clientId]="clientId" (credential)="onGoogle($event)" />
        @if (tab() === "email") {
          <tf-consent [(checked)]="consent" />
        }
      }
    </div>
    <ng-container footer>
      {{ i18n.t("auth.noAccount") }} <a routerLink="/signup" class="font-bold text-gold-300 hover:underline">{{ i18n.t("auth.signUp") }}</a>
    </ng-container>
  </tf-auth-shell>`,
})
export class LoginPage {
  protected readonly i18n = inject(I18n);
  protected readonly cfg = inject(Data).authConfig();
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly val = val;
  protected readonly digits = (s: string) => s.replace(/\D/g, "");
  protected readonly tabs = ["email", "phone"] as const;
  protected readonly tab = signal<"email" | "phone">("email");
  protected readonly error = signal<string | null>(null);
  protected readonly notice = signal<string | null>(null);
  protected readonly needsVerify = signal(false);
  protected readonly busy = signal(false);
  protected readonly email = signal("");
  protected readonly password = signal("");
  protected readonly phone = signal("");
  protected readonly code = signal("");
  protected readonly otpSent = signal(false);
  protected readonly cooldown = signal(0);
  protected readonly consent = signal(false);

  constructor() {
    // Query-string messages are applied after hydration so server and browser HTML match.
    afterNextRender(() => {
      const q = this.route.snapshot.queryParamMap;
      if (q.get("expired")) this.error.set(this.i18n.t("auth.sessionExpired"));
      if (q.get("reset")) this.notice.set(this.i18n.t("auth.passwordUpdated"));
    });
    effect((onCleanup) => {
      if (this.cooldown() <= 0) return;
      const id = setTimeout(() => this.cooldown.update((c) => c - 1), 1000);
      onCleanup(() => clearTimeout(id));
    });
  }

  private done(user: User) {
    void this.router.navigateByUrl(nextPath(user, this.route.snapshot.queryParamMap.get("next")), { replaceUrl: true });
  }

  private async run(fn: () => Promise<void>) {
    this.busy.set(true);
    this.error.set(null);
    this.notice.set(null);
    try {
      await fn();
    } catch (e) {
      if (e instanceof ApiError && e.code === "EMAIL_NOT_VERIFIED") this.needsVerify.set(true);
      if (e instanceof ApiError && e.code === "OTP_COOLDOWN") this.cooldown.set(Number((e.details as { retryAfterSec?: number })?.retryAfterSec ?? 60));
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected onEmail() {
    if (!this.email() || !this.password()) return;
    void this.run(async () => this.done((await api<{ user: User }>("/v1/auth/login", { method: "POST", body: { email: this.email(), password: this.password() }, noRefresh: true })).user));
  }

  protected sendOtp() {
    void this.run(async () => {
      const r = await api<{ resendAfterSec: number }>("/v1/auth/otp/request", { method: "POST", body: { phone: this.phone() }, noRefresh: true });
      this.otpSent.set(true);
      this.cooldown.set(r.resendAfterSec);
    });
  }

  protected onPhone() {
    if (!this.otpSent()) return this.sendOtp();
    void this.run(async () =>
      this.done(
        (await api<{ user: User }>("/v1/auth/otp/verify", { method: "POST", body: { phone: this.phone(), code: this.code(), acceptTerms: this.consent(), ageConfirmed18: this.consent() }, noRefresh: true })).user,
      ),
    );
  }

  protected onGoogle(idToken: string) {
    void this.run(async () => this.done((await api<{ user: User }>("/v1/auth/google", { method: "POST", body: { idToken, acceptTerms: this.consent(), ageConfirmed18: this.consent() }, noRefresh: true })).user));
  }

  protected resend() {
    void this.run(async () => {
      await api("/v1/auth/resend-verification", { method: "POST", body: { email: this.email() }, noRefresh: true });
      this.needsVerify.set(false);
      this.notice.set(this.i18n.t("auth.checkEmailBody"));
    });
  }
}

@Component({
  selector: "tf-signup",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthShell, ConsentLine, GoogleButton, RouterLink, Spinner],
  template: `@if (sent()) {
      <tf-auth-shell [title]="i18n.t('auth.checkEmail')">
        <div class="space-y-4 text-center">
          <div class="text-5xl" aria-hidden="true">📬</div>
          <p class="text-sm text-slate-300">{{ i18n.t("auth.checkEmailBody") }}</p>
          <p class="text-sm font-bold text-white">{{ email() }}</p>
          @if (resent()) {
            <div class="alert alert-success" role="status">✓ {{ i18n.t("auth.checkEmailBody") }}</div>
          }
          <button type="button" class="btn btn-dark w-full" (click)="resend()">{{ i18n.t("auth.resendVerification") }}</button>
        </div>
      </tf-auth-shell>
    } @else {
      <tf-auth-shell [title]="i18n.t('auth.createTitle')">
        <form (submit)="$event.preventDefault(); submit()" class="space-y-4" novalidate>
          @if (error() && !hasFieldErrors()) {
            <div class="alert alert-error" role="alert">{{ error() }}</div>
          }
          <div>
            <label class="label" for="name">{{ i18n.t("auth.name") }}</label>
            <input id="name" class="input" autocomplete="name" required maxlength="80" [value]="name()" (input)="name.set(val($event))" [attr.aria-invalid]="!!errors()['name']" />
            @if (errors()["name"]; as e) {
              <p class="field-error" role="alert">{{ e }}</p>
            }
          </div>
          <div>
            <label class="label" for="email">{{ i18n.t("auth.email") }}</label>
            <input id="email" class="input" type="email" autocomplete="email" required [value]="email()" (input)="email.set(val($event))" [attr.aria-invalid]="!!errors()['email']" />
            @if (errors()["email"]; as e) {
              <p class="field-error" role="alert">{{ e }}</p>
            }
          </div>
          <div>
            <label class="label" for="password">{{ i18n.t("auth.password") }}</label>
            <input id="password" class="input" type="password" autocomplete="new-password" required minlength="10" maxlength="128" [value]="password()" (input)="password.set(val($event))" [attr.aria-invalid]="!!errors()['password']" />
            @if (password()) {
              <div class="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
                @for (i of [0, 1, 2, 3]; track i) {
                  <span class="h-1.5 rounded-full" [class]="i < strength() ? (strength() >= 3 ? 'bg-emerald-400' : 'bg-gold-400') : 'bg-white/10'"></span>
                }
              </div>
            }
            @if (errors()["password"]; as e) {
              <p class="field-error" role="alert">{{ e }}</p>
            } @else {
              <p class="hint">{{ i18n.t("auth.passwordHint") }}</p>
            }
          </div>
          <tf-consent [(checked)]="consent" />
          @if (errors()["acceptTerms"] || errors()["ageConfirmed18"]) {
            <p class="field-error">{{ errors()["acceptTerms"] ?? errors()["ageConfirmed18"] }}</p>
          }
          <button type="submit" class="btn btn-gold btn-lg w-full" [disabled]="busy() || !consent()">
            @if (busy()) {
              <tf-spinner size="h-4 w-4" />
            }
            {{ i18n.t("auth.signUp") }}
          </button>
          @if (cfg.data()?.googleClientId; as clientId) {
            <div class="flex items-center gap-3 text-xs text-slate-500"><span class="h-px flex-1 bg-white/10"></span> {{ i18n.t("auth.or") }} <span class="h-px flex-1 bg-white/10"></span></div>
            <tf-google [clientId]="clientId" text="signup_with" (credential)="google($event)" />
          }
        </form>
        <ng-container footer>
          {{ i18n.t("auth.haveAccount") }} <a routerLink="/login" class="font-bold text-gold-300 hover:underline">{{ i18n.t("auth.signIn") }}</a>
        </ng-container>
      </tf-auth-shell>
    }`,
})
export class SignupPage {
  protected readonly i18n = inject(I18n);
  protected readonly cfg = inject(Data).authConfig();
  private readonly router = inject(Router);
  protected readonly val = val;
  protected readonly name = signal("");
  protected readonly email = signal("");
  protected readonly password = signal("");
  protected readonly consent = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly errors = signal<Record<string, string>>({});
  protected readonly hasFieldErrors = computed(() => Object.keys(this.errors()).length > 0);
  protected readonly sent = signal(false);
  protected readonly resent = signal(false);
  protected readonly strength = computed(() => passwordStrength(this.password()));

  protected async submit() {
    this.busy.set(true);
    this.error.set(null);
    this.errors.set({});
    try {
      await api("/v1/auth/signup", {
        method: "POST",
        body: { name: this.name(), email: this.email(), password: this.password(), locale: this.i18n.locale(), acceptTerms: this.consent(), ageConfirmed18: this.consent() },
        noRefresh: true,
      });
      this.sent.set(true);
    } catch (e) {
      this.errors.set(fieldErrors(e));
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async resend() {
    try {
      await api("/v1/auth/resend-verification", { method: "POST", body: { email: this.email() }, noRefresh: true });
      this.resent.set(true);
    } catch {
      /* the endpoint never reveals whether the address exists */
    }
  }

  protected async google(idToken: string) {
    this.error.set(null);
    try {
      const r = await api<{ user: User }>("/v1/auth/google", { method: "POST", body: { idToken, acceptTerms: this.consent(), ageConfirmed18: this.consent() }, noRefresh: true });
      void this.router.navigateByUrl(nextPath(r.user, null), { replaceUrl: true });
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
}

@Component({
  selector: "tf-forgot",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthShell, RouterLink, Spinner],
  template: `<tf-auth-shell [title]="i18n.t('auth.resetTitle')">
    @if (state() === "sent") {
      <div class="alert alert-success" role="status">{{ i18n.t("auth.resetSent") }}</div>
    } @else {
      <form (submit)="$event.preventDefault(); submit()" class="space-y-4">
        @if (error()) {
          <div class="alert alert-error" role="alert">{{ error() }}</div>
        }
        <div>
          <label class="label" for="email">{{ i18n.t("auth.email") }}</label>
          <input id="email" class="input" type="email" autocomplete="email" required [value]="email()" (input)="email.set(val($event))" />
        </div>
        <button type="submit" class="btn btn-gold w-full" [disabled]="state() === 'busy' || !email()">
          @if (state() === "busy") {
            <tf-spinner size="h-4 w-4" />
          }
          {{ i18n.t("auth.resetSend") }}
        </button>
      </form>
    }
    <ng-container footer><a routerLink="/login" class="font-bold text-gold-300">{{ i18n.t("auth.signIn") }}</a></ng-container>
  </tf-auth-shell>`,
})
export class ForgotPasswordPage {
  protected readonly i18n = inject(I18n);
  protected readonly val = val;
  protected readonly email = signal("");
  protected readonly state = signal<"idle" | "busy" | "sent">("idle");
  protected readonly error = signal<string | null>(null);

  protected async submit() {
    if (!this.email()) return;
    this.state.set("busy");
    this.error.set(null);
    try {
      await api("/v1/auth/password/forgot", { method: "POST", body: { email: this.email() }, noRefresh: true });
      this.state.set("sent");
    } catch (e) {
      this.error.set(errorMessage(e));
      this.state.set("idle");
    }
  }
}

@Component({
  selector: "tf-reset",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthShell, Spinner],
  template: `<tf-auth-shell [title]="i18n.t('auth.setPassword')">
    <form (submit)="$event.preventDefault(); submit()" class="space-y-4">
      @if (error()) {
        <div class="alert alert-error" role="alert">{{ error() }}</div>
      }
      <div>
        <label class="label" for="pw">{{ i18n.t("auth.newPassword") }}</label>
        <input id="pw" class="input" type="password" autocomplete="new-password" required minlength="10" [value]="password()" (input)="password.set(val($event))" />
        <p class="hint">{{ i18n.t("auth.passwordHint") }}</p>
      </div>
      <button type="submit" class="btn btn-gold w-full" [disabled]="busy() || password().length < 10">
        @if (busy()) {
          <tf-spinner size="h-4 w-4" />
        }
        {{ i18n.t("auth.setPassword") }}
      </button>
    </form>
  </tf-auth-shell>`,
})
export class ResetPasswordPage {
  protected readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly val = val;
  protected readonly password = signal("");
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async submit() {
    this.busy.set(true);
    this.error.set(null);
    try {
      await api("/v1/auth/password/reset", { method: "POST", body: { token: this.route.snapshot.queryParamMap.get("token") ?? "", password: this.password() }, noRefresh: true });
      void this.router.navigateByUrl("/login?reset=1", { replaceUrl: true });
    } catch (e) {
      this.error.set(errorMessage(e));
      this.busy.set(false);
    }
  }
}

@Component({
  selector: "tf-verify",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AuthShell, RouterLink, Spinner],
  template: `<tf-auth-shell [title]="i18n.t('auth.verifying')">
    @if (error()) {
      <div class="space-y-4">
        <div class="alert alert-error" role="alert">{{ error() }}</div>
        <a routerLink="/login" class="block text-center text-sm font-bold text-gold-300">{{ i18n.t("auth.signIn") }}</a>
      </div>
    } @else {
      <div class="flex justify-center py-6 text-gold-400"><tf-spinner size="h-8 w-8" /></div>
    }
  </tf-auth-shell>`,
})
export class VerifyEmailPage {
  protected readonly i18n = inject(I18n);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly error = signal<string | null>(null);

  constructor() {
    // Browser only, once: verification tokens are single-use.
    afterNextRender(() => {
      const token = this.route.snapshot.queryParamMap.get("token");
      if (!token) return this.error.set("Missing verification token.");
      api<{ user: User }>("/v1/auth/verify-email", { method: "POST", body: { token }, noRefresh: true })
        .then((r) => this.router.navigateByUrl(nextPath(r.user, null), { replaceUrl: true }))
        .catch((e) => this.error.set(errorMessage(e)));
    });
  }
}
