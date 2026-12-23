import { RenderMode, type ServerRoute } from "@angular/ssr";
import { CLIENT_ONLY } from "./app.routes";

/**
 * Public pages are server-rendered at build time (full HTML for search engines and fast
 * first paint). Signed-in pages depend on the session cookie, so they render in the browser.
 */
export const serverRoutes: ServerRoute[] = [
  ...["", "login", "signup", "forgot-password", "reset-password", "verify-email", "terms", "privacy"].map((path): ServerRoute => ({ path, renderMode: RenderMode.Prerender })),
  ...CLIENT_ONLY.map((path): ServerRoute => ({ path, renderMode: RenderMode.Client })),
  { path: "**", renderMode: RenderMode.Client },
];
