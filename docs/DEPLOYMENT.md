# Deploying ThaliFit (free tier)

| Part | Host | Free tier notes |
|---|---|---|
| PostgreSQL | **Neon** | 1 GB storage per project, scales to zero, no expiry |
| Backend (gateway + 4 services) | **Render** web service (Docker) | 750 instance-hours/month per workspace; **sleeps after 15 min idle, ~1 min cold start** |
| Web app | **Vercel** (Hobby) | Static Angular build (public pages pre-rendered); config in `apps/web/vercel.json` |
| Email | **Brevo** HTTPS API | 300 emails/day free. Render free services block SMTP ports, so use the API, not SMTP |
| SMS OTP | MSG91 (India) | Paid per SMS, needs DLT registration; leave `SMS_PROVIDER=disabled` until ready |
| Redis (optional) | Upstash | Only needed when you run more than one backend instance |

> **Why one backend container?** Render's 750 free hours are shared by the whole workspace, so five always-on free services would run out mid-month. On the free tier the image runs all five services as **separate processes** inside one container. Only the gateway is public; the others listen on `127.0.0.1`. Each service keeps its own DB schema, so splitting them later is a configuration change, not a rewrite (see "Scaling" below).
>
> Free Render instances sleep when idle, so the first request after a quiet period takes about a minute. Before real users arrive, move the API to a paid instance (~$7/month) or another always-on host.

## 1. Push the code to GitHub
Create a private repository and push this folder. CI runs automatically.

## 2. Database (Neon)
1. Create a project in region **AWS Asia Pacific (Singapore)** or **Mumbai** if offered.
2. Copy the **pooled** connection string (ends with `?sslmode=require`).
3. Nothing else to do: services create their schemas and seed the food catalog on first boot.

## 3. Secrets
The Render blueprint generates `JWT_KEY_SEED` and `OTP_PEPPER` automatically; the services derive their
Ed25519 signing keys from the seed. (Alternatively set `JWT_PRIVATE_KEY`/`JWT_PUBLIC_KEY` PEMs, e.g. from
`pnpm keys:generate`.) Never commit secrets. Rotating `JWT_KEY_SEED` signs everyone out.

## 4. Backend (Render)
1. Render dashboard → **New → Blueprint** → select your repo (uses `render.yaml`).
2. Fill the `sync: false` variables:
   - `DATABASE_URL` (Neon)
   - `APP_URL` and `ALLOWED_ORIGINS` = your Vercel URL, e.g. `https://thalifit.vercel.app`
   - `BREVO_API_KEY`, `EMAIL_FROM` (a sender verified in Brevo)
   - `GOOGLE_CLIENT_ID` (optional, see step 6)
3. Deploy. Check `https://<service>.onrender.com/readyz` returns `{"status":"ready"}`.

## 5. Web (Vercel)
1. **Add New Project** → import the repo → **Root Directory: `apps/web`** (Vercel detects pnpm workspaces).
2. Build settings come from `apps/web/vercel.json` (framework "Other", `pnpm build`, output `dist/browser`). The `/api/*` rewrite there points at the Render URL — change it if your backend URL differs.
   The same file sets the security headers. Its Content-Security-Policy lists SHA-256 hashes of Angular's small inline bootstrap scripts instead of allowing `'unsafe-inline'`; CI fails if they drift (`pnpm --filter @thalifit/web csp`), and `pnpm --filter @thalifit/web csp:write` updates them after an Angular upgrade.
3. Deploy. The browser only ever talks to your Vercel domain; cookies stay first-party.

## 6. Google sign-in (optional)
Google Cloud Console → APIs & Services → Credentials → **OAuth client ID (Web)**.
Authorised JavaScript origins: your Vercel URL and custom domain. Put the client ID in `GOOGLE_CLIENT_ID` on Render. The button appears automatically.

## 7. Phone OTP (optional, India)
1. Register your sender ID and OTP template on a DLT portal (TRAI requirement), then create an MSG91 OTP template.
2. Set `SMS_PROVIDER=msg91`, `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`. Twilio is also supported for international numbers.
3. Verify the request format against MSG91's current OTP API documentation before go-live.

## 8. Custom domain
Point `thalifit.in` at Vercel and update `APP_URL` / `ALLOWED_ORIGINS` on Render.

## Scaling beyond free tier
- Set `SERVICE=gateway|auth|food|planner|progress` on separate Render **private services** (same image), and point the gateway's `AUTH_URL` / `FOOD_URL` / `PLANNER_URL` / `PROGRESS_URL` at them.
- Add `REDIS_URL` so rate limits are shared across replicas.
- Optionally give each service its own database by giving it its own `DATABASE_URL`. Services never read each other's tables.
- Self-hosting: `Dockerfile.backend` and `Dockerfile.web` (run the web image with `-e GATEWAY_URL=...`; it serves the build with the same rewrites and headers as Vercel). Local production preview: `pnpm --filter @thalifit/web build && pnpm --filter @thalifit/web start`.

## Operations
- Health: `/healthz` (liveness), `/readyz` (DB / upstream readiness).
- Logs are JSON (pino) with `x-request-id` correlation across services. Secrets, cookies, OTPs and passwords are redacted.
- Backups: Neon point-in-time restore (free plan has a short window; take regular `pg_dump`s).
- Rollback: Render and Vercel both support one-click redeploy of a previous build.
