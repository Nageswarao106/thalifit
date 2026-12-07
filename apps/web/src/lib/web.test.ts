import { describe, expect, it } from "vitest";
import { ACTIVITY_LEVELS, ALLERGENS, CONDITIONS, DIET_TYPES, GOALS, LIMITATIONS, RELIGIOUS_PREFS, ZONES } from "@thalifit/core";
import { DICT } from "./dictionary";
import { addDays, dayIndexOf, mondayOf, portionLabel } from "./format";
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
