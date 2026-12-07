/**
 * Browser API client. All calls go to same-origin /api/* (proxied to the gateway),
 * so session cookies are first-party and httpOnly. Handles:
 * - CSRF header on every request
 * - transparent access-token refresh (single-flight across concurrent calls)
 * - uniform ApiError with server error codes for UI messages
 */
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { path: string; message: string }[] | Record<string, unknown>,
  ) {
    super(message);
  }
}

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch("/api/v1/auth/refresh", { method: "POST", headers: { "x-requested-with": "thalifit" }, credentials: "same-origin" });
      if (res.ok) return true;
      if (res.status === 409) {
        await new Promise((r) => setTimeout(r, 400)); // another tab refreshed; cookies now updated
        continue;
      }
      return false;
    }
    return true;
  })().finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  /** Do not try refreshing on 401 (used by auth screens). */
  noRefresh?: boolean;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const doFetch = () =>
    fetch(`/api${path}`, {
      method: opts.method ?? "GET",
      credentials: "same-origin",
      signal: opts.signal,
      headers: {
        accept: "application/json",
        "x-requested-with": "thalifit",
        ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });

  let res = await doFetch();
  if (res.status === 401 && !opts.noRefresh && !path.startsWith("/v1/auth/refresh")) {
    if (await refreshSession()) res = await doFetch();
    else if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
      window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}&expired=1`;
    }
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    /* non-JSON (e.g. platform error page) */
  }
  if (!res.ok) {
    const e = (data as { error?: { code?: string; message?: string; details?: never } } | undefined)?.error;
    throw new ApiError(
      res.status,
      e?.code ?? (res.status >= 500 ? "SERVER_ERROR" : "REQUEST_FAILED"),
      e?.message ?? (res.status >= 500 ? "Our servers are having a moment. Please try again." : "Request failed"),
      e?.details,
    );
  }
  return data as T;
}

/** Download a binary file (Excel export, data export). */
export async function download(path: string, fallbackName: string) {
  let res = await fetch(`/api${path}`, { credentials: "same-origin", headers: { "x-requested-with": "thalifit" } });
  if (res.status === 401 && (await refreshSession())) {
    res = await fetch(`/api${path}`, { credentials: "same-origin", headers: { "x-requested-with": "thalifit" } });
  }
  if (!res.ok) throw new ApiError(res.status, "DOWNLOAD_FAILED", "Download failed. Please try again.");
  const blob = await res.blob();
  const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** First field-level validation message, or the general message. */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (Array.isArray(err.details) && err.details[0]) return err.details[0].message;
    return err.message;
  }
  if (err instanceof TypeError) return "You appear to be offline. Check your connection.";
  return "Something went wrong. Please try again.";
}

export function fieldErrors(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (err instanceof ApiError && Array.isArray(err.details)) {
    for (const d of err.details) if (!out[d.path]) out[d.path] = d.message;
  }
  return out;
}
