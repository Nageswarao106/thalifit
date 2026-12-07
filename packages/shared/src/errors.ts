/**
 * Typed application errors. Every error that crosses a service boundary is
 * serialised as `{ error: { code, message, details?, requestId } }` and never
 * leaks stack traces or internal messages for 5xx responses.
 */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message: string, details?: unknown) =>
  new AppError(400, "BAD_REQUEST", message, details);
export const unauthorized = (message = "Authentication required") =>
  new AppError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have access to this resource") =>
  new AppError(403, "FORBIDDEN", message);
export const notFound = (message = "Resource not found") => new AppError(404, "NOT_FOUND", message);
export const conflict = (message: string) => new AppError(409, "CONFLICT", message);
export const tooManyRequests = (message = "Too many requests, please slow down") =>
  new AppError(429, "TOO_MANY_REQUESTS", message);
export const upstreamError = (message = "A dependent service is unavailable") =>
  new AppError(502, "UPSTREAM_ERROR", message);
