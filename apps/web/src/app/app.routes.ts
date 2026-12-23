import type { Routes } from "@angular/router";
import { guestOnly, requireSession } from "./core/auth";

const page = (title: string) => (title ? `${title} · ThaliFit` : "ThaliFit — Indian meal plans & workouts");

export const routes: Routes = [
  { path: "", pathMatch: "full", title: page(""), loadComponent: () => import("./pages/landing").then((m) => m.LandingPage) },
  { path: "login", title: page("Sign in"), canActivate: [guestOnly], loadComponent: () => import("./pages/auth").then((m) => m.LoginPage) },
  { path: "signup", title: page("Create account"), canActivate: [guestOnly], loadComponent: () => import("./pages/auth").then((m) => m.SignupPage) },
  { path: "forgot-password", title: page("Reset password"), loadComponent: () => import("./pages/auth").then((m) => m.ForgotPasswordPage) },
  { path: "reset-password", title: page("Set a new password"), loadComponent: () => import("./pages/auth").then((m) => m.ResetPasswordPage) },
  { path: "verify-email", title: page("Verify email"), loadComponent: () => import("./pages/auth").then((m) => m.VerifyEmailPage) },
  { path: "terms", title: page("Terms of Use"), loadComponent: () => import("./pages/legal").then((m) => m.TermsPage) },
  { path: "privacy", title: page("Privacy Policy"), loadComponent: () => import("./pages/legal").then((m) => m.PrivacyPage) },
  { path: "onboarding", title: page("Set up"), canActivate: [requireSession], loadComponent: () => import("./pages/onboarding").then((m) => m.OnboardingPage) },
  {
    path: "",
    canActivate: [requireSession],
    loadComponent: () => import("./ui/shells").then((m) => m.AppShell),
    children: [
      { path: "dashboard", title: page("Today"), loadComponent: () => import("./pages/dashboard").then((m) => m.DashboardPage) },
      { path: "plan", title: page("Meal plan"), loadComponent: () => import("./pages/plan").then((m) => m.PlanPage) },
      { path: "diary", title: page("Food diary"), loadComponent: () => import("./pages/diary").then((m) => m.DiaryPage) },
      { path: "foods", title: page("Foods"), loadComponent: () => import("./pages/foods").then((m) => m.FoodsPage) },
      { path: "workouts", title: page("Workouts"), loadComponent: () => import("./pages/workouts").then((m) => m.WorkoutsPage) },
      { path: "progress", title: page("Progress"), loadComponent: () => import("./pages/progress").then((m) => m.ProgressPage) },
      { path: "settings", title: page("Settings"), loadComponent: () => import("./pages/settings").then((m) => m.SettingsPage) },
    ],
  },
  { path: "**", title: page("Not found"), loadComponent: () => import("./pages/legal").then((m) => m.NotFoundPage) },
];

/** Signed-in areas, rendered in the browser only (they need the session). */
export const CLIENT_ONLY = ["onboarding", "dashboard", "plan", "diary", "foods", "workouts", "progress", "settings"];
