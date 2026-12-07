"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import type { BodyMetric, Checkin, Food, MealPlan, Profile, ProgressSummary, Targets, Today, User, WorkoutPlan } from "./types";

export const qk = {
  me: ["me"] as const,
  profile: ["profile"] as const,
  plan: (week: string) => ["plan", week] as const,
  today: (date: string) => ["today", date] as const,
  diary: (date: string) => ["diary", date] as const,
  workouts: ["workouts"] as const,
  summary: (today: string) => ["progress-summary", today] as const,
  metrics: (from: string, to: string) => ["metrics", from, to] as const,
  checkins: (from: string, to: string) => ["checkins", from, to] as const,
  foods: (qs: string) => ["foods", qs] as const,
  sessions: ["sessions"] as const,
  authConfig: ["auth-config"] as const,
};

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => api<{ user: User }>("/v1/auth/me").then((r) => r.user) });

export const useProfile = () =>
  useQuery({ queryKey: qk.profile, queryFn: () => api<{ profile: Profile | null; targets: Targets | null }>("/v1/profile") });

export const usePlan = (week: string) =>
  useQuery({ queryKey: qk.plan(week), queryFn: () => api<{ plan: MealPlan | null }>(`/v1/plans?weekStart=${week}`).then((r) => r.plan) });

export const useToday = (date: string) => useQuery({ queryKey: qk.today(date), queryFn: () => api<Today>(`/v1/today?date=${date}`) });

export const useWorkouts = () =>
  useQuery({ queryKey: qk.workouts, queryFn: () => api<{ plan: WorkoutPlan | null }>("/v1/workouts").then((r) => r.plan) });

export const useSummary = (today: string) => useQuery({ queryKey: qk.summary(today), queryFn: () => api<ProgressSummary>(`/v1/progress/summary?today=${today}`) });

export const useMetrics = (from: string, to: string) =>
  useQuery({ queryKey: qk.metrics(from, to), queryFn: () => api<{ items: BodyMetric[] }>(`/v1/progress/metrics?from=${from}&to=${to}`).then((r) => r.items) });

export const useCheckins = (from: string, to: string) =>
  useQuery({ queryKey: qk.checkins(from, to), queryFn: () => api<{ items: Checkin[] }>(`/v1/progress/checkins?from=${from}&to=${to}`).then((r) => r.items) });

export const useFoodSearch = (qs: string, enabled = true) =>
  useQuery({
    queryKey: qk.foods(qs),
    queryFn: ({ signal }) => api<{ items: Food[]; total: number }>(`/v1/foods/search?${qs}`, { signal }),
    enabled,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });

export const useAuthConfig = () =>
  useQuery({
    queryKey: qk.authConfig,
    queryFn: () => api<{ googleClientId: string | null; phoneOtpEnabled: boolean }>("/v1/auth/config", { noRefresh: true }),
    staleTime: Infinity,
  });

/** Invalidate everything that depends on what was eaten / planned for a date. */
export function useInvalidateDay() {
  const qc = useQueryClient();
  return (date?: string) => {
    void qc.invalidateQueries({ queryKey: ["today"] });
    void qc.invalidateQueries({ queryKey: ["plan"] });
    if (date) void qc.invalidateQueries({ queryKey: qk.diary(date) });
    void qc.invalidateQueries({ queryKey: ["diary"] });
  };
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api("/v1/auth/logout", { method: "POST", noRefresh: true }),
    onSettled: () => {
      qc.clear();
      window.location.href = "/login";
    },
  });
}
