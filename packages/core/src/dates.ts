/** Date helpers that work on plain 'YYYY-MM-DD' strings in UTC to avoid timezone drift. */

export function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function parseIsoDate(s: string): Date {
  return new Date(`${s}T00:00:00Z`);
}

export function addDays(s: string, n: number): string {
  const d = parseIsoDate(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toIsoDate(d);
}

/** Monday of the week containing `s` (ISO weeks; Indian calendars commonly start Monday too). */
export function weekStart(s: string): string {
  const d = parseIsoDate(s);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = Monday
  return addDays(s, -dow);
}

/** 0 = Monday … 6 = Sunday */
export function dayIndexOf(s: string): number {
  return (parseIsoDate(s).getUTCDay() + 6) % 7;
}

/** Today's date in a given IANA timezone (defaults to India Standard Time). */
export function todayIn(timeZone = "Asia/Kolkata", now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  return parts; // en-CA formats as YYYY-MM-DD
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseIsoDate(b).getTime() - parseIsoDate(a).getTime()) / 86_400_000);
}
