import { z } from "zod";
import {
  ACTIVITY_LEVELS,
  ALLERGENS,
  CONDITIONS,
  DIET_TYPES,
  EXPERIENCE_LEVELS,
  GOALS,
  LIFE_STAGES,
  LIMITATIONS,
  PACES,
  RELIGIOUS_PREFS,
  SEXES,
  WORKOUT_SETTINGS,
  ZONES,
} from "@thalifit/core";
import { isoDate, safeText } from "@thalifit/shared";

const COMMON_PASSWORDS = new Set([
  "password123",
  "1234567890",
  "qwertyuiop",
  "iloveyou123",
  "password@123",
  "india@1234",
  "welcome@123",
  "admin@12345",
  "abcd@123456",
  "qwerty@1234",
]);

export const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .email("Enter a valid email address");

export const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Use at most 128 characters")
  .refine((p) => !COMMON_PASSWORDS.has(p.toLowerCase()), "This password is too common")
  .refine((p) => /[A-Za-z]/.test(p) && /[0-9\W_]/.test(p), "Mix letters with numbers or symbols");

/** Indian mobile numbers. Accepts 98765 43210, 09876543210, +91 98765-43210. Returns E.164. */
export const indianPhone = z
  .string()
  .transform((s) => s.replace(/[\s()-]/g, ""))
  .transform((s) => s.replace(/^(?:\+?91|0)(?=\d{10}$)/, ""))
  .refine((s) => /^[6-9]\d{9}$/.test(s), "Enter a valid 10-digit Indian mobile number")
  .transform((s) => `+91${s}`);

export const consent = {
  acceptTerms: z.literal(true, { error: "Please accept the Terms and Privacy Policy" }),
  ageConfirmed18: z.literal(true, { error: "You must be 18 or older to use ThaliFit" }),
};

export const signupBody = z.object({
  name: safeText(80),
  email,
  password,
  locale: z.enum(["en", "hi"]).default("en"),
  ...consent,
});

export const loginBody = z.object({ email, password: z.string().min(1).max(128) });
export const tokenBody = z.object({ token: z.string().min(20).max(200) });
export const emailOnlyBody = z.object({ email });
export const resetBody = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordBody = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const otpRequestBody = z.object({ phone: indianPhone });
export const optionalConsent = {
  acceptTerms: z.boolean().optional(),
  ageConfirmed18: z.boolean().optional(),
  name: safeText(80).optional(),
};
export const otpVerifyBody = z.object({ phone: indianPhone, code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"), ...optionalConsent });
export const googleBody = z.object({ idToken: z.string().min(100).max(4096), ...optionalConsent });

const uniq = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z.array(item).max(max).transform((a) => [...new Set(a)] as z.infer<T>[]);

export const profileBody = z.object({
  name: safeText(80).optional(),
  locale: z.enum(["en", "hi"]).optional(),
  sex: z.enum(SEXES),
  dateOfBirth: isoDate,
  heightCm: z.number().min(120).max(230),
  weightKg: z.number().min(30).max(300),
  targetWeightKg: z.number().min(30).max(300).nullable().optional(),
  activity: z.enum(ACTIVITY_LEVELS),
  goal: z.enum(GOALS),
  pace: z.enum(PACES).default("moderate"),
  timezone: z
    .string()
    .max(64)
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, "Unknown timezone")
    .default("Asia/Kolkata"),
  preferences: z.object({
    dietType: z.enum(DIET_TYPES),
    religious: uniq(z.enum(RELIGIOUS_PREFS), 5).default([]),
    allergies: uniq(z.enum(ALLERGENS), 10).default([]),
    excludeFoods: uniq(z.string().regex(/^[a-z0-9_]+$/), 50).default([]),
    zones: uniq(z.enum(ZONES), 4).refine((z) => z.length > 0, "Pick at least one region").default(["pan_indian"]),
    cuisines: uniq(z.string().regex(/^[a-z_ ]+$/).max(30), 10).default([]),
    mealsPerDay: z.union([z.literal(3), z.literal(4)]).default(4),
    fastingDays: uniq(z.number().int().min(0).max(6), 7).default([]),
    conditions: uniq(z.enum(CONDITIONS), 9).default([]),
    lifeStage: z.enum(LIFE_STAGES).default("none"),
    workoutSetting: z.enum(WORKOUT_SETTINGS).default("home"),
    experience: z.enum(EXPERIENCE_LEVELS).default("beginner"),
    workoutDays: z.number().int().min(0).max(7).default(3),
    limitations: uniq(z.enum(LIMITATIONS), 3).default([]),
    stepGoal: z.number().int().min(1000).max(40000).default(8000),
  }),
  targetOverrides: z
    .object({
      calories: z.number().int().min(1000).max(6000).optional(),
      protein: z.number().int().min(20).max(400).optional(),
      fiber: z.number().int().min(10).max(80).optional(),
      waterMl: z.number().int().min(1000).max(7000).optional(),
    })
    .default({}),
  healthConsent: z.boolean().default(false),
});
export type ProfileInput = z.infer<typeof profileBody>;

export const weightPatchBody = z.object({ weightKg: z.number().min(30).max(300) });
export const deleteAccountBody = z.object({ confirm: z.literal("DELETE") });
