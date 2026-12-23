import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { RouterLink } from "@angular/router";
import { I18n } from "../core/i18n";
import { LegalPage } from "../ui/shells";

/** DRAFT — have this reviewed by a qualified lawyer before launch. */
@Component({
  selector: "tf-terms",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LegalPage],
  template: `<tf-legal title="Terms of Use" updated="7 December 2026">
      <h2>1. Eligibility</h2>
      <p>You must be at least 18 years old to create an account.</p>
      <h2>2. Not medical advice</h2>
      <p>
        ThaliFit provides general nutrition and fitness information for healthy adults. It is not a substitute for advice from a doctor, registered dietitian or
        qualified trainer. Nutrition values are estimates and vary with recipes and portion sizes. If you have a medical condition, are pregnant or breastfeeding,
        or take medication, consult a healthcare professional before changing your diet or exercise. Stop exercising and seek help if you feel pain, dizziness or
        breathlessness.
      </p>
      <h2>3. Your account</h2>
      <p>Keep your credentials secure. You are responsible for activity under your account. Tell us promptly about any unauthorised use.</p>
      <h2>4. Acceptable use</h2>
      <p>Do not attempt to disrupt, reverse-engineer or gain unauthorised access to the service, or use it to harm others.</p>
      <h2>5. Pricing</h2>
      <p>ThaliFit is currently free. If we introduce paid features, we will tell you in advance; existing free features will not be charged without your consent.</p>
      <h2>6. Liability</h2>
      <p>To the extent permitted by law, ThaliFit is provided "as is" and we are not liable for indirect or consequential losses arising from its use.</p>
      <h2>7. Governing law</h2>
      <p>These terms are governed by the laws of India. Courts at [City] shall have jurisdiction.</p>
    </tf-legal>`,
})
export class TermsPage {}

/**
 * DRAFT — structured around India's Digital Personal Data Protection Act, 2023 and DPDP
 * Rules, 2025. Have it reviewed by a qualified lawyer and fill in the operator details
 * (legal entity, address, Grievance Officer) before launch.
 */
@Component({
  selector: "tf-privacy",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LegalPage],
  template: `<tf-legal title="Privacy Policy" updated="7 December 2026">
      <p>
        This policy explains how ThaliFit ("we") collects and uses your personal data when you use our website and services. We act as the
        Data Fiduciary under India's Digital Personal Data Protection Act, 2023 ("DPDP Act").
      </p>
      <h2>What we collect</h2>
      <ul>
        <li>Account data: name, email address and/or mobile number, and a password hash (we never store your password).</li>
        <li>Profile data you enter: sex, date of birth, height, weight, goals, food preferences, allergies and fasting days.</li>
        <li>Health data you choose to share (e.g. diabetes, PCOS, pregnancy). We only use it with your explicit consent, which you can withdraw in Settings.</li>
        <li>Usage data you create: meal plans, food diary, workouts, measurements and check-ins.</li>
        <li>Security data: sign-in times, IP address and device/browser type, to protect your account.</li>
      </ul>
      <h2>Why we use it</h2>
      <ul>
        <li>To calculate your targets and generate personalised meal and workout plans.</li>
        <li>To keep your account secure (fraud prevention, rate limiting, audit logs).</li>
        <li>To send essential messages (verification codes, password resets). We do not send marketing without separate consent.</li>
      </ul>
      <p>We do not sell your personal data and we do not use your health data for advertising.</p>
      <h2>Your rights</h2>
      <ul>
        <li>Access: download a copy of all your data from Settings → Your data.</li>
        <li>Correction: edit your profile at any time.</li>
        <li>Erasure: delete your account from Settings; your data is removed from all our services.</li>
        <li>Withdraw consent for health data at any time.</li>
        <li>Grievance redressal: contact our Grievance Officer (details below). You may also approach the Data Protection Board of India.</li>
      </ul>
      <h2>Children</h2>
      <p>ThaliFit is only for adults aged 18 and above. We do not knowingly process children's personal data.</p>
      <h2>Security & retention</h2>
      <p>
        Data is encrypted in transit (HTTPS). Passwords are hashed with Argon2id. One-time codes and reset links expire quickly. Security logs are kept for up to 12 months.
        Account data is kept until you delete your account.
      </p>
      <h2>Processors</h2>
      <p>We use trusted service providers for hosting, database, email and SMS delivery, bound by contracts to protect your data.</p>
      <h2>Contact</h2>
      <p>Grievance Officer: [Name], [Email], [Postal address]. We aim to respond within the period required by law.</p>
    </tf-legal>`,
})
export class PrivacyPage {}

@Component({
  selector: "tf-not-found",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `<div class="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
    <p class="text-6xl" aria-hidden="true">🍽️</p>
    <h1 class="text-2xl font-black text-white">{{ i18n.t("ui.notFound") }}</h1>
    <p class="text-sm text-slate-400">{{ i18n.t("ui.notFoundBody") }}</p>
    <a routerLink="/" class="btn btn-gold">{{ i18n.t("ui.goHome") }}</a>
  </div>`,
})
export class NotFoundPage {
  protected readonly i18n = inject(I18n);
}
