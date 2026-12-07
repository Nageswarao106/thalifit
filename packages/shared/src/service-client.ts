import { AppError, upstreamError } from "./errors.js";

export interface CallOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** User's access token — forwarded so downstream services authorise the same user. */
  token?: string;
  requestId?: string;
  timeoutMs?: number;
}

/**
 * Small HTTP client for synchronous service-to-service calls.
 * - propagates the caller's bearer token and request id
 * - hard timeout; one retry for idempotent GETs on network failure/5xx
 * - maps downstream 4xx to the same AppError so callers can surface them
 */
export function createServiceClient(baseUrl: string, serviceName: string) {
  const base = baseUrl.replace(/\/$/, "");
  return async function call<T>(path: string, opts: CallOptions = {}): Promise<T> {
    const method = opts.method ?? "GET";
    const attempts = method === "GET" ? 2 : 1;
    let lastErr: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 8_000);
      try {
        const res = await fetch(`${base}${path}`, {
          method,
          signal: ctrl.signal,
          headers: {
            accept: "application/json",
            ...(opts.body !== undefined ? { "content-type": "application/json" } : {}),
            ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
            ...(opts.requestId ? { "x-request-id": opts.requestId } : {}),
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        });
        const text = await res.text();
        const data = text ? (JSON.parse(text) as unknown) : undefined;
        if (res.ok) return data as T;
        const err = (data as { error?: { code?: string; message?: string } } | undefined)?.error;
        if (res.status >= 400 && res.status < 500) {
          throw new AppError(res.status, err?.code ?? "UPSTREAM_CLIENT_ERROR", err?.message ?? `${serviceName} rejected the request`);
        }
        lastErr = upstreamError(`${serviceName} is temporarily unavailable`);
      } catch (e) {
        if (e instanceof AppError && e.statusCode < 500) throw e;
        lastErr = e instanceof AppError ? e : upstreamError(`${serviceName} is temporarily unavailable`);
      } finally {
        clearTimeout(timer);
      }
    }
    throw lastErr;
  };
}

export type ServiceClient = ReturnType<typeof createServiceClient>;
