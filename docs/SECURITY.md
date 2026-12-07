# Security model

## Authentication & sessions
- **Passwords**: Argon2id (m=19 MiB, t=2, p=1, OWASP). At least 10 characters, common passwords rejected. A dummy hash check runs for unknown emails so response timing doesn't reveal which accounts exist.
- **Account enumeration**: signup, resend-verification and forgot-password always return the same response. If someone signs up with an existing email, the real owner gets a notification email.
- **Lockout**: 5 failed logins lock the account for 15 minutes. Credential endpoints also have per-IP rate limits.
- **Email verification** is required before password sign-in.
- **Tokens**: short-lived (15 min) EdDSA/Ed25519 access JWTs with `iss`, `aud`, `typ` and `kid`. Refresh tokens are opaque random values; only a SHA-256 hash is stored.
- **Refresh rotation with reuse detection**: every refresh rotates the token. Replaying an old token after a 30 s grace window (which covers multiple tabs) revokes the session.
- **Cookies**: `httpOnly`, `Secure` (production), `SameSite=Lax` (access) / `Strict` (refresh, path-scoped to `/api/v1/auth`). Tokens are never exposed to JavaScript.
- **Phone OTP**: 6-digit codes from a CSPRNG, stored as HMAC-SHA256 with a server pepper, 5-minute expiry, 5 attempts, 60 s resend cooldown, 5 per hour per number, single use.
- **Google**: ID tokens are verified against Google's JWKS (issuer, audience, expiry, `email_verified`).
- Password reset and password change revoke other sessions. Users can see and revoke devices.

## Edge (gateway)
- Only the gateway is internet-facing; internal services bind to loopback (single container) or private networking.
- CSRF: every state-changing request needs `X-Requested-With: thalifit` plus an allow-listed `Origin` (if present). CORS is closed to unknown origins.
- Unauthenticated requests are rejected at the edge; **every service verifies the JWT again** (zero-trust).
- Internal-only routes (`/v1/catalog/*`, `/v1/account/data`) are not routable from outside.
- Request size limits, global and per-route rate limits (Redis-backed when configured), and request-ID propagation.

## Application
- All input validated with zod at service boundaries; SQL is fully parameterised (LIKE wildcards escaped).
- Every query is scoped by `user_id` from the verified token. Integration tests assert cross-user isolation on every resource.
- Uniform error envelope; no stack traces or internal messages leak on 5xx.
- Security headers: strict CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy and Permissions-Policy (web); helmet on all APIs.
- Spreadsheet export neutralises formula injection (`=`, `+`, `-`, `@`).
- Post-login redirects only accept same-site relative paths (open-redirect safe).
- Services refuse to boot with unsafe production config (console email/SMS, missing origins, missing keys).

## Privacy (India DPDP Act 2023 / DPDP Rules 2025)
- Users must confirm they are 18+ (no processing of children's data) and accept the Terms and Privacy Policy.
- Health data (conditions, pregnancy) needs separate explicit consent; without consent it is dropped.
- **Right to access**: one-click JSON export aggregated from all services.
- **Right to erasure**: account deletion removes data from every service. If any service fails, the identity is kept so the user can retry, so nothing is left orphaned.
- Logs redact authorization headers, cookies, passwords, OTPs and tokens. Identifiers in logs are masked.
- Retention: OTPs are purged after 1 day, expired tokens after 7 days, and the security audit log after 12 months.

## Supply chain
Dependabot (npm, Actions, Docker), `pnpm audit` in CI (fails on high/critical), CodeQL `security-extended`, and Trivy image scanning. Images run as non-root.

Known accepted item: `glob@7`, used deep inside `exceljs` → `archiver` (moderate advisory affects the glob **CLI**, which is never invoked). Revisit when exceljs publishes an update.

## Reporting
Email security@<your-domain> (set up before launch). Please don't open public issues for vulnerabilities.
