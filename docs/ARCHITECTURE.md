# Architecture

## Services

| Service | Owns (Postgres schema) | Responsibilities | Calls |
|---|---|---|---|
| **gateway** | none | Public edge: cookie→bearer, CSRF/origin, JWT pre-check, rate limit, routing, account export/delete orchestration | all |
| **auth** | `auth` | Users, sessions, verification/reset tokens, OTP, Google, profile, target computation, audit log | — |
| **food** | `food` | Seeded catalog (versioned by content hash), trigram search incl. Hindi/aliases, custom foods, meal templates | — |
| **planner** | `planner` | Weekly meal plans, meal swap, diary, today view, workout plans & logs, Excel export | auth (targets), food (catalog) |
| **progress** | `progress` | Body metrics, daily check-ins, trends, streaks | auth (profile weight sync) |

Shared pure logic lives in `packages/core` (no I/O), so the same rules run in tests, services and the web app.

### Communication
Service calls are synchronous HTTP that **forward the user's access token** and `x-request-id`. Downstream services authorise the same user (no privileged internal credentials). The client has timeouts, retries idempotent GETs once, and maps 4xx errors through.

### Data ownership
Each service owns its schema; no cross-schema queries. Plans and diary entries **snapshot** food nutrients when created, so later catalog changes never rewrite history.

### Migrations & seeding
Migrations are embedded in each service and applied at boot under a per-schema advisory lock (safe with multiple replicas). The food catalog upserts by slug only when its content hash changes.

### Plan generation (core)
1. Filter templates by diet class, Jain, religious rules, allergies, dislikes, and vrat-only foods on fasting days.
2. Weighted random selection (seeded, so reproducible) favouring the user's regions/cuisines, with no back-to-back repeats.
3. Scale each meal to its share of daily calories. Fixed items (oil, chutney, drinks, salad) are not scaled.
4. Top up protein with up to two diet-compatible boosters, then trim carbs to compensate.

### Targets (core)
Mifflin-St Jeor BMR × activity, goal-based deficit/surplus (deficit capped at 25% of TDEE), sex-specific calorie floors. Protein on adjusted body weight. Fat 25%, carbs are the remainder (capped at 45% for diabetes/PCOS). Fibre at 15 g/1000 kcal. Water at 35 ml/kg. Pregnancy and lactation additions follow ICMR-NIN 2020, with medical-supervision warnings.

## Web app
Angular 22 with standalone components, signals and zoneless change detection. Public pages (home, sign-in/up, password reset, legal) are server-rendered at build time with `@angular/ssr` pre-rendering, so search engines and first visits get full HTML; signed-in pages render in the browser because they depend on the session. The browser calls same-origin `/api/*`, which the host (Vercel, or `apps/web/scripts/serve.mjs` when self-hosting) rewrites to the gateway, so cookies are first-party on the web domain. A small signal-based query cache (`core/query.ts`) handles shared fetching, stale-time, retries for cold servers, prefix invalidation and optimistic updates; the API client refreshes tokens transparently and shares one refresh across concurrent calls. Route guards use the non-sensitive `tf_li` hint cookie for redirects only; real authorisation is always at the API. Strings live in a typed two-column (en/hi) dictionary; adding a language means adding a column.
