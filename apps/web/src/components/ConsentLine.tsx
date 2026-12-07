"use client";

import Link from "next/link";
import { Checkbox } from "./ui";
import { useI18n } from "@/lib/i18n";

export function ConsentLine({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const { t } = useI18n();
  return (
    <Checkbox checked={checked} onChange={onChange}>
      {t("auth.consent")}{" "}
      <Link href="/terms" target="_blank" className="font-semibold text-brand-700 underline">
        {t("auth.terms")}
      </Link>{" "}
      {t("auth.and")}{" "}
      <Link href="/privacy" target="_blank" className="font-semibold text-brand-700 underline">
        {t("auth.privacy")}
      </Link>
      .
    </Checkbox>
  );
}

export { nextPath } from "@/lib/redirect";
