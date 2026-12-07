"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DICT, type DictKey, type Locale } from "./dictionary";

interface I18n {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: DictKey) => string;
  days: readonly string[];
  /** Pick the localised variant of a data field (e.g. food.nameHi). */
  pick: (en: string, hi?: string | null) => string;
}

const Ctx = createContext<I18n | null>(null);
const COOKIE = "tf_lang";

export function I18nProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initial);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    document.cookie = `${COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale === "hi" ? "hi" : "en-IN";
  }, [locale]);

  const value = useMemo<I18n>(() => {
    const idx = locale === "hi" ? 1 : 0;
    return {
      locale,
      setLocale,
      t: (key) => {
        const v = DICT[key][idx];
        return typeof v === "string" ? v : String(v);
      },
      days: DICT["f.days"][idx] as readonly string[],
      pick: (en, hi) => (locale === "hi" && hi ? hi : en),
    };
  }, [locale, setLocale]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n must be used inside I18nProvider");
  return v;
}

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { locale, setLocale } = useI18n();
  return (
    <div role="group" aria-label="Language" className={`inline-flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs font-semibold ${className}`}>
      {(["en", "hi"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          aria-pressed={locale === l}
          className={`rounded-lg px-2.5 py-1 transition ${locale === l ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
        >
          {l === "en" ? "English" : "हिन्दी"}
        </button>
      ))}
    </div>
  );
}
