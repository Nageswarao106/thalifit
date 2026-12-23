import { Injectable, inject } from "@angular/core";
import type { Macros } from "@thalifit/core";
import { api } from "./api";
import { QueryClient, type Query } from "./query";
import type { BodyMetric, Checkin, DiaryEntry, Food, MealPlan, Profile, ProgressSummary, Targets, Today, User, WorkoutDay, WorkoutPlan } from "./types";

export const qk = {
  me: ["me"] as const,
  profile: ["profile"] as const,
  plan: (week: string) => ["plan", week] as const,
  today: (date: string) => ["today", date] as const,
  diary: (date: string) => ["diary", date] as const,
  workouts: ["workouts"] as const,
  workoutLog: (date: string) => ["workout-log", date] as const,
  summary: (today: string) => ["progress-summary", today] as const,
  metrics: (from: string, to: string) => ["metrics", from, to] as const,
  checkins: (from: string, to: string) => ["checkins", from, to] as const,
  foods: (qs: string) => ["foods", qs] as const,
  sessions: ["sessions"] as const,
  authConfig: ["auth-config"] as const,
};

export type ProfileResp = { profile: Profile | null; targets: Targets | null };
export type DiaryResp = { date: string; entries: DiaryEntry[]; totals: Macros };
export type AuthConfig = { googleClientId: string | null; phoneOtpEnabled: boolean };
export type Session = { id: string; userAgent: string; ip: string; lastUsedAt: string; current: boolean };

/** Typed, cached reads. Every method takes a function so keys can depend on signals. */
@Injectable({ providedIn: "root" })
export class Data {
  readonly qc = inject(QueryClient);

  me(): Query<User> {
    return this.qc.query(() => ({ key: qk.me, fn: (signal) => api<{ user: User }>("/v1/auth/me", { signal }).then((r) => r.user) }));
  }

  profile(): Query<ProfileResp> {
    return this.qc.query(() => ({ key: qk.profile, fn: (signal) => api<ProfileResp>("/v1/profile", { signal }) }));
  }

  plan(week: () => string): Query<MealPlan | null> {
    return this.qc.query(() => {
      const w = week();
      return { key: qk.plan(w), fn: (signal) => api<{ plan: MealPlan | null }>(`/v1/plans?weekStart=${w}`, { signal }).then((r) => r.plan) };
    });
  }

  today(date: () => string): Query<Today> {
    return this.qc.query(() => {
      const d = date();
      return { key: qk.today(d), fn: (signal) => api<Today>(`/v1/today?date=${d}`, { signal }) };
    });
  }

  diary(date: () => string): Query<DiaryResp> {
    return this.qc.query(() => {
      const d = date();
      return { key: qk.diary(d), fn: (signal) => api<DiaryResp>(`/v1/diary?date=${d}`, { signal }) };
    });
  }

  workouts(): Query<WorkoutPlan | null> {
    return this.qc.query(() => ({ key: qk.workouts, fn: (signal) => api<{ plan: WorkoutPlan | null }>("/v1/workouts", { signal }).then((r) => r.plan) }));
  }

  workoutLog(date: () => string): Query<WorkoutDay | null> {
    return this.qc.query(() => {
      const d = date();
      return { key: qk.workoutLog(d), fn: (signal) => api<{ workout: WorkoutDay | null }>(`/v1/today?date=${d}`, { signal }).then((r) => r.workout) };
    });
  }

  summary(today: () => string): Query<ProgressSummary> {
    return this.qc.query(() => {
      const d = today();
      return { key: qk.summary(d), fn: (signal) => api<ProgressSummary>(`/v1/progress/summary?today=${d}`, { signal }) };
    });
  }

  metrics(range: () => [string, string]): Query<BodyMetric[]> {
    return this.qc.query(() => {
      const [from, to] = range();
      return { key: qk.metrics(from, to), fn: (signal) => api<{ items: BodyMetric[] }>(`/v1/progress/metrics?from=${from}&to=${to}`, { signal }).then((r) => r.items) };
    });
  }

  checkins(range: () => [string, string]): Query<Checkin[]> {
    return this.qc.query(() => {
      const [from, to] = range();
      return { key: qk.checkins(from, to), fn: (signal) => api<{ items: Checkin[] }>(`/v1/progress/checkins?from=${from}&to=${to}`, { signal }).then((r) => r.items) };
    });
  }

  foods(qs: () => string, enabled: () => boolean = () => true): Query<{ items: Food[]; total: number }> {
    return this.qc.query(() => {
      const q = qs();
      return {
        key: qk.foods(q),
        fn: (signal) => api<{ items: Food[]; total: number }>(`/v1/foods/search?${q}`, { signal }),
        enabled: enabled(),
        staleTime: 5 * 60_000,
        keepPrevious: true,
      };
    });
  }

  sessions(): Query<Session[]> {
    return this.qc.query(() => ({ key: qk.sessions, fn: (signal) => api<{ sessions: Session[] }>("/v1/auth/sessions", { signal }).then((r) => r.sessions) }));
  }

  authConfig(): Query<AuthConfig> {
    return this.qc.query(() => ({ key: qk.authConfig, fn: (signal) => api<AuthConfig>("/v1/auth/config", { signal, noRefresh: true }), staleTime: Infinity }));
  }

  /** Refresh everything that depends on what was eaten / planned for a date. */
  invalidateDay(): void {
    void this.qc.invalidate(["today"]);
    void this.qc.invalidate(["plan"]);
    void this.qc.invalidate(["diary"]);
  }

  async logout(): Promise<void> {
    try {
      await api("/v1/auth/logout", { method: "POST", noRefresh: true });
    } finally {
      this.qc.clear();
      window.location.href = "/login";
    }
  }
}
