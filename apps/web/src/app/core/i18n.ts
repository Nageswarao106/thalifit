import { DOCUMENT, Injectable, PLATFORM_ID, computed, effect, inject, signal } from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import { DICT, type DictKey, type Locale } from "./dictionary";

const COOKIE = "tf_lang";

export function readCookie(doc: Document, name: string): string | null {
  const m = new RegExp(`(?:^|; )${name}=([^;]*)`).exec(doc.cookie ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

/**
 * English / Hindi UI strings. `t()` reads the locale signal, so templates re-render
 * automatically when the language changes.
 */
@Injectable({ providedIn: "root" })
export class I18n {
  private readonly doc = inject(DOCUMENT);
  private readonly browser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly locale = signal<Locale>(this.browser && readCookie(this.doc, COOKIE) === "hi" ? "hi" : "en");
  private readonly idx = computed(() => (this.locale() === "hi" ? 1 : 0));
  readonly days = computed(() => DICT["f.days"][this.idx()] as readonly string[]);

  constructor() {
    effect(() => {
      this.doc.documentElement.lang = this.locale() === "hi" ? "hi" : "en-IN";
    });
  }

  setLocale(l: Locale) {
    this.locale.set(l);
    if (this.browser) this.doc.cookie = `${COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
  }

  t(key: DictKey | string): string {
    const entry = (DICT as Record<string, readonly unknown[]>)[key];
    if (!entry) return key;
    return String(entry[this.idx()]);
  }

  /** Pick the localised variant of a data field (e.g. food.nameHi). */
  pick(en: string | null | undefined, hi?: string | null): string {
    return this.locale() === "hi" && hi ? hi : (en ?? "");
  }
}
