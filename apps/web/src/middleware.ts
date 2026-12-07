import { NextResponse, type NextRequest } from "next/server";

const APP_ROUTES = ["/dashboard", "/plan", "/diary", "/workouts", "/progress", "/foods", "/settings", "/onboarding"];
const AUTH_ROUTES = ["/login", "/signup"];

/**
 * Routing only — real authorisation happens at the API. The `tf_li` cookie is a
 * non-sensitive "probably signed in" hint set alongside the httpOnly session cookies.
 */
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const signedIn = req.cookies.get("tf_li")?.value === "1";
  if (!signedIn && APP_ROUTES.some((r) => pathname === r || pathname.startsWith(`${r}/`))) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  if (signedIn && AUTH_ROUTES.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!api|_next|favicon|icon|robots|sitemap).*)"] };
