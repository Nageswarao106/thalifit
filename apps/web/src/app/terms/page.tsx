import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms of Use" };

/** DRAFT — have this reviewed by a qualified lawyer before launch. */
export default function TermsPage() {
  return (
    <LegalPage title="Terms of Use" updated="7 December 2026">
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
      <p>To the extent permitted by law, ThaliFit is provided &quot;as is&quot; and we are not liable for indirect or consequential losses arising from its use.</p>
      <h2>7. Governing law</h2>
      <p>These terms are governed by the laws of India. Courts at [City] shall have jurisdiction.</p>
    </LegalPage>
  );
}
