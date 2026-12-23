import { Injectable, signal } from "@angular/core";
import { DAYS, DICT, type DictKey, type Locale } from "./dictionary";

export function readCookie(doc: Document, name: string): string | null {
  const m = new RegExp(`(?:^|; )${name}=([^;]*)`).exec(doc.cookie ?? "");
  return m ? decodeURIComponent(m[1]!) : null;
}

/** UI copy lookup (English). Components pass a dictionary key to `t()`; data fields use `pick()`. */
@Injectable({ providedIn: "root" })
export class I18n {
  readonly locale = signal<Locale>("en").asReadonly();
  readonly days = signal<readonly string[]>(DAYS).asReadonly();

  t(key: DictKey | string): string {
    return (DICT as Record<string, string>)[key] ?? key;
  }

  /** Food and meal names come with optional translations; the app shows the English name. */
  pick(en: string | null | undefined, _translated?: string | null): string {
    return en ?? "";
  }
}
