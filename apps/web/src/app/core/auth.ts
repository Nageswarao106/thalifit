import { DOCUMENT, PLATFORM_ID, inject } from "@angular/core";
import { isPlatformBrowser } from "@angular/common";
import { Router, type CanActivateFn } from "@angular/router";
import { readCookie } from "./i18n";

/**
 * Routing hints only — real authorisation happens at the API. `tf_li` is a non-sensitive
 * "probably signed in" cookie set next to the httpOnly session cookies.
 */
function signedIn(): boolean {
  return readCookie(inject(DOCUMENT), "tf_li") === "1";
}

export const requireSession: CanActivateFn = (_route, state) => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
  if (signedIn()) return true;
  return inject(Router).createUrlTree(["/login"], { queryParams: { next: state.url } });
};

export const guestOnly: CanActivateFn = () => {
  if (!isPlatformBrowser(inject(PLATFORM_ID))) return true;
  return signedIn() ? inject(Router).createUrlTree(["/dashboard"]) : true;
};
