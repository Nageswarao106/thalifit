# ThaliFit

Personalised **Indian** nutrition and fitness platform: calorie/protein/fibre targets, 7-day regional meal plans, a food diary, workouts and progress tracking. Available in **English and Hindi**.

- **378 foods & 170 meal templates** from every region: North, South, East, West, Northeast and Central India, plus global foods for Indians abroad
- Vegetarian, eggetarian, Jain, vegan, pescatarian, non-veg · no onion/garlic, sattvic, no beef/pork, halal · 10 allergens · **vrat/upvas days**
- Health-aware targets: Mifflin-St Jeor, Asian-Indian BMI cut-offs, ICMR-NIN fibre/pregnancy guidance, adjustments for diabetes/PCOS, kidney disease, hypertension and pregnancy
- Gym, home or yoga workouts, adapted for knee, lower-back and shoulder issues
- Email + password, **Google**, and **mobile OTP (+91)** sign-in · DPDP-ready data export & deletion
- Microservices: API gateway + auth, food, planner and progress services, each owning its own Postgres schema

```
browser ──► Angular web (Vercel) ──/api/*──► Gateway ──► auth     (identity, sessions, profile, targets)
                                                    ├──► food     (catalog, search, custom foods)
                                                    ├──► planner  (meal plans, diary, workouts, Excel)
                                                    └──► progress (weight, measurements, check-ins)
                                                              │
                                                       PostgreSQL (schema per service)  · Redis (optional)
```

## Quick start (local)

Requirements: Node 22, pnpm 10, PostgreSQL 14+ (Redis optional).

```bash
pnpm install
pnpm run init:env                # writes .env with fresh JWT keys + secrets
createdb thalifit                # or edit DATABASE_URL in .env
pnpm dev                         # all services + web → http://localhost:3000
```

In development, verification emails and OTP codes are **printed to the backend log** (`[dev email]`, `[dev sms]`).

Or with Docker: `pnpm run init:env && docker compose up --build`.

## Tests

| Command | What it covers |
|---|---|
| `pnpm test` | 459 unit tests: targets maths, diet/Jain/vrat rules, plan generators, **energy checks for every food** in the catalog, translations, redirect safety |
| `pnpm test:integration` | 50 tests across all four services against real Postgres: auth flows, token rotation/reuse detection, lockout, OTP limits, isolation between users, Excel export |
| `pnpm build:services && pnpm test:e2e` | 21-step journey through the gateway against real running processes (signup → plan → diary → weigh-in → export → delete) |
| `pnpm lint` / `pnpm -r typecheck` | ESLint (zero warnings) and strict TypeScript |

CI (GitHub Actions) runs all of the above, plus the web build, Docker image builds, a Trivy image scan, `pnpm audit` and CodeQL.

## Docs

- [Deployment guide (free tier: Neon + Render + Vercel)](docs/DEPLOYMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Security](docs/SECURITY.md)
- [Nutrition data & methodology](docs/NUTRITION_DATA.md)
- [Launch checklist](docs/LAUNCH_CHECKLIST.md)

## Repository layout

```
apps/web            Angular 22 app (standalone components, signals, SSR pre-rendering, Tailwind 4, en/hi)
services/gateway    Edge: cookie→bearer, CSRF/origin checks, JWT pre-check, rate limits, routing, account orchestration
services/auth       Identity, sessions, Google/OTP, profile & targets
services/food       Food catalog (seeded), fuzzy search, custom foods, meal templates
services/planner    Meal-plan & workout generation, diary, Excel export
services/progress   Body metrics, daily check-ins, trends & streaks
packages/core       Pure domain logic (targets, diet rules, generators) — framework-free
packages/catalog    Curated foods, meal templates, exercise library
packages/shared     Hardened server factory, config, auth verification, DB & migrations
scripts/            Dev runner, production supervisor, E2E test, secret setup
```
