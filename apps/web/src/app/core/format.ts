import type { Basis } from "@thalifit/core";

export function todayLocal(timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function mondayOf(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return addDays(date, -((d.getUTCDay() + 6) % 7));
}

export function dayIndexOf(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export function prettyDate(date: string, locale: "en" | "hi", opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }) {
  return new Intl.DateTimeFormat(locale === "hi" ? "hi-IN" : "en-IN", { ...opts, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

/** "150 g", "250 ml", "2 rotis (~80 g)" */
export function portionLabel(qty: number, basis: Basis, pieceName?: string | null, gramsPerPiece?: number | null): string {
  if (basis === "100g") return `${qty} g`;
  if (basis === "100ml") return `${qty} ml`;
  const n = pieceName ?? "pc";
  const plural = qty === 1 ? n : n.endsWith("s") ? n : `${n}s`;
  return `${qty} ${plural}${gramsPerPiece ? ` (~${Math.round(qty * gramsPerPiece)} g)` : ""}`;
}

export function unitShort(basis: Basis, pieceName?: string | null) {
  return basis === "100g" ? "g" : basis === "100ml" ? "ml" : (pieceName ?? "pc");
}

export const fmt = (n: number, dp = 0) => (Number.isFinite(n) ? n.toLocaleString("en-IN", { maximumFractionDigits: dp, minimumFractionDigits: 0 }) : "–");

export function pct(value: number, target: number) {
  return target > 0 ? Math.round((value / target) * 100) : 0;
}
