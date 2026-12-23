import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ACTIVITY_LEVELS, ALLERGENS, CONDITIONS, DIET_TYPES, GOALS, LIMITATIONS, PACES, RELIGIOUS_PREFS, SLOTS, ZONES } from "@thalifit/core";
import { DICT } from "./dictionary";
import { addDays, dayIndexOf, mondayOf, portionLabel } from "./format";
import { deviceLabel, macroSplit, passwordStrength, slotForHour } from "./helpers";
import { nextPath } from "./redirect";

describe("post-login redirect (open-redirect protection)", () => {
  const u = { onboarded: true };
  it.each([
    ["/plan", "/plan"],
    ["//evil.com", "/dashboard"],
    ["/\\evil.com", "/dashboard"],
    ["https://evil.com", "/dashboard"],
    [null, "/dashboard"],
  ])("%s → %s", (next, expected) => expect(nextPath(u, next)).toBe(expected));
  it("sends new users to onboarding", () => expect(nextPath({ onboarded: false }, "/plan")).toBe("/onboarding"));
});

describe("translations", () => {
  it("every entry has non-empty English and Hindi text", () => {
    for (const [k, [en, hi]] of Object.entries(DICT)) {
      expect(String(en).length, k).toBeGreaterThan(0);
      expect(String(hi).length, k).toBeGreaterThan(0);
    }
  });
  it("covers every option shown in onboarding", () => {
    const keys = new Set(Object.keys(DICT));
    const need = [
      ...DIET_TYPES.map((v) => `f.diet.${v}`),
      ...GOALS.map((v) => `f.goal.${v}`),
      ...ACTIVITY_LEVELS.map((v) => `f.activity.${v}`),
      ...ZONES.map((v) => `zone.${v}`),
      ...ALLERGENS.map((v) => `al.${v}`),
      ...RELIGIOUS_PREFS.map((v) => `rel.${v}`),
      ...CONDITIONS.map((v) => `cond.${v}`),
      ...LIMITATIONS.map((v) => `lim.${v}`),
      ...["full_body_a", "full_body_b", "full_body_c", "upper_a", "upper_b", "lower_a", "lower_b", "push", "pull", "legs", "cardio_core", "yoga_flow", "recovery", "rest"].map((v) => `focus.${v}`),
    ];
    for (const k of need) expect(keys.has(k), k).toBe(true);
  });
});

describe("date & portion helpers", () => {
  it("weeks start on Monday", () => {
    expect(mondayOf("2026-12-13")).toBe("2026-12-07");
    expect(dayIndexOf("2026-12-07")).toBe(0);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("labels portions", () => {
    expect(portionLabel(2, "piece", "roti", 40)).toBe("2 rotis (~80 g)");
    expect(portionLabel(150, "100g")).toBe("150 g");
  });
});

describe("UI helpers", () => {
  it("splits meal calories into protein / carbs / fat shares", () => {
    const s = macroSplit({ protein: 25, carbs: 50, fat: 10 }); // 100 + 200 + 90 kcal
    expect(s.p + s.c + s.f).toBeCloseTo(100);
    expect(s.c).toBeCloseTo((200 / 390) * 100);
    expect(macroSplit({ protein: 0, carbs: 0, fat: 0 })).toEqual({ p: 0, c: 0, f: 0 });
  });
  it("picks the meal slot from the hour", () => {
    expect([7, 12, 17, 21].map(slotForHour)).toEqual(["breakfast", "lunch", "snack", "dinner"]);
  });
  it("rates password strength", () => {
    expect(passwordStrength("short")).toBe(0);
    expect(passwordStrength("Pesarattu-2026!")).toBe(4);
  });
  it("labels devices", () => {
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile")).toBe("Chrome · Android");
    expect(deviceLabel("")).toBe("Browser · Device");
  });
});

describe("every translation key used in the UI exists", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts") && !f.endsWith(".spec.ts"));
  const source = files.map((f) => readFileSync(join(root, f), "utf8")).join("\n");
  const keys = new Set(Object.keys(DICT));

  it("static keys in t(\"…\") calls", () => {
    const used = [...source.matchAll(/\bt\(\s*["']([a-zA-Z0-9_.]+)["']\s*\)/g)].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(150);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it("keys referenced from data tables (nav, features, steps)", () => {
    const used = [...source.matchAll(/(?:label|t|d|title):\s*"((?:nav|landing|onb|ui|slot)\.[a-zA-Z0-9_.]+)"/g)].map((m) => m[1]!);
    expect(used.length).toBeGreaterThan(10);
    for (const k of used) expect(keys.has(k), k).toBe(true);
  });

  it("dynamic prefixes cover every value they can take", () => {
    const need = [
      ...SLOTS.map((v) => `slot.${v}`),
      ...["strength", "cardio", "recovery", "rest"].map((v) => `kind.${v}`),
      ...["gym", "home", "yoga_walk"].map((v) => `ws.${v}`),
      ...["beginner", "intermediate", "advanced"].map((v) => `exp.${v}`),
      ...["underweight", "normal", "overweight", "obese"].map((v) => `bmi.${v}`),
      ...PACES.map((v) => `f.pace.${v}`),
      ...["male", "female", "other"].map((v) => `f.sex.${v}`),
      ...["none", "pregnant", "lactating"].map((v) => `ls.${v}`),
      "f.meals.3",
      "f.meals.4",
    ];
    for (const k of need) expect(keys.has(k), k).toBe(true);
  });
});
