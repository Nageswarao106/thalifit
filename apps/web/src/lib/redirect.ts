/** Where to go after a successful sign-in. Only same-site relative paths are honoured (no open redirects). */
export function nextPath(user: { onboarded: boolean }, next: string | null): string {
  if (!user.onboarded) return "/onboarding";
  if (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\")) return next;
  return "/dashboard";
}
