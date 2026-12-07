import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy Policy" };

/**
 * DRAFT — structured around India's Digital Personal Data Protection Act, 2023 and
 * DPDP Rules, 2025. Have it reviewed by a qualified lawyer and fill in the operator
 * details (legal entity, address, Grievance Officer) before launch.
 */
export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="7 December 2026">
      <p>
        This policy explains how ThaliFit (&quot;we&quot;) collects and uses your personal data when you use our website and services. We act as the
        Data Fiduciary under India&apos;s Digital Personal Data Protection Act, 2023 (&quot;DPDP Act&quot;).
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
      <p>ThaliFit is only for adults aged 18 and above. We do not knowingly process children&apos;s personal data.</p>
      <h2>Security & retention</h2>
      <p>
        Data is encrypted in transit (HTTPS). Passwords are hashed with Argon2id. One-time codes and reset links expire quickly. Security logs are kept for up to 12 months.
        Account data is kept until you delete your account.
      </p>
      <h2>Processors</h2>
      <p>We use trusted service providers for hosting, database, email and SMS delivery, bound by contracts to protect your data.</p>
      <h2>Contact</h2>
      <p>Grievance Officer: [Name], [Email], [Postal address]. We aim to respond within the period required by law.</p>
    </LegalPage>
  );
}
