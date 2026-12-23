import type { Slot } from "@thalifit/core";

/** Suggested meal times shown on cards (a typical Indian day). */
export const SLOT_TIME: Record<Slot, string> = { breakfast: "08:00", lunch: "13:30", snack: "17:00", dinner: "20:30" };

/** Which meal a food logged at this hour most likely belongs to. */
export function slotForHour(h: number): Slot {
  return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 19 ? "snack" : "dinner";
}

/** Calorie share (%) of protein / carbs / fat, for the thin split bar on meal cards. */
export function macroSplit(m: { protein: number; carbs: number; fat: number }) {
  const p = m.protein * 4;
  const c = m.carbs * 4;
  const f = m.fat * 9;
  const total = p + c + f || 1;
  return { p: (p / total) * 100, c: (c / total) * 100, f: (f / total) * 100 };
}

/** 0–4 password strength meter used on sign-up. */
export function passwordStrength(p: string): number {
  let s = 0;
  if (p.length >= 10) s++;
  if (p.length >= 14) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p)) s++;
  if (/[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(4, s);
}

/** "Chrome · Android" from a user-agent string (sessions list). */
export function deviceLabel(ua: string): string {
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const br = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${br} · ${os}`;
}
