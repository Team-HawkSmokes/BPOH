# Architecture

Current state after Phase 12. It covers the full marketplace: auth, candidate/employer/admin workspaces, public search, applications, typing, messaging, notifications, reviews, reports, privacy and operations.

## Monorepo (pnpm workspaces)

```
apps/web          Next.js 15 App Router, React 19, Tailwind CSS v4 (port 3000)
apps/api          Express 5 + TypeScript REST API (port 4000)
packages/shared   Zod enums/schemas, labels, shared types (TypeScript source, no build step)
supabase/         Supabase CLI project: config, migrations, seed, pgTAP tests (local stack only)
design-reference/ Figma Make export, the visual source of truth (not part of the workspace)
docs/             Spec, decisions, design diff, architecture
.github/          CI workflow and PR template
```

Root scripts run across all workspace packages: `pnpm dev` (web + api in parallel), `build`, `lint`, `typecheck`, `test`.

## Web (`apps/web`)

- **Design tokens**: `app/globals.css` defines the export's palette, radii and font as a Tailwind v4 `@theme`, so both utilities (`bg-lime`, `text-ink`) and CSS variables (`var(--color-lime)`) are available. Component CSS is ported from `design-reference/src/index.css` into `styles/*.css`, keeping the export's class names.
- **Font**: Inter via `next/font/google` (400/700), exposed as `--font-inter`.
- **Components**: `components/ui/*` holds every reusable component from spec §4, typed and accessible. `components/layout/*` holds Header, TrustStrip, Footer, PublicLayout, SideNav, WorkspaceHeader, MobileTabs and WorkspaceLayout (candidate/employer/admin). All route links come from `components/layout/nav-config.ts`.
- **Production data**: public pages render on the server with `PublicLayout` and read the API; the browser only calls same-origin `/api/backend/*`. Filters and sorts live in the URL, and search results are rendered from database queries (Postgres FTS + facets), never hard-coded.
- **Workspaces**: `/candidate`, `/employer` and `/admin` pages use `WorkspacePage`, which calls `requireUser(role)` (session + role + MFA) and loads unread notifications before rendering the shared shell. Client screens use `useApi`/`api()` and the proxy.
- **Candidate**: 7-step autosaving onboarding (`ProfileEditor`), resume upload, workspace/availability, typing test, applications, saved jobs, messages, notifications and settings.
- **Employer**: company profile and verification, multi-step autosaving job form with lifecycle actions, applicant list/kanban and detail with state transitions, private notes, resume snapshot download, messages, notifications and settings.
- **Admin**: trust-desk KPIs, verification queue and decision screen with risk signals and signed document links, job take-down/restore, review moderation, reports inbox with SLA, user suspension and the immutable audit log.
- **Accessibility primitives**: `lib/useFocusTrap.ts` (focus trap, Escape, scroll lock, focus restore), shared by Modal, Drawer and the mobile FilterPanel. Skip links, named icon buttons, 44px hit areas and reduced-motion handling are in the shared components.
- **System screens**: branded 404, route error boundary, global error boundary and an offline banner (`components/system/OfflineBanner`).
- **Visual test surface**: `/ui-kit` and `/ui-kit/layouts/[variant]`. These are dev-only and return 404 when `NODE_ENV=production`.
- **Tests**: Vitest + React Testing Library (jsdom). There is at least one test per interactive component, plus guards. One guard fails if lime is used as text outside dark surfaces; another runs axe over the rendered kit. Playwright covers the end-to-end journeys and axe on core public pages (see `e2e/` and `docs/RUNBOOK.md`).
- **Security headers**: `next.config.ts` sets CSP, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` and COOP. The CSP allows only same-origin connections; the API proxy is the only backend the browser sees.
- **Packaging**: `output: 'standalone'` for the Docker image; the web image copies the standalone server, static assets and `public/`.

## API (`apps/api`)

Middleware order in `createApp()`:
1. `helmet` (CSP, HSTS, frame, referrer headers)
2. `pino-http`: structured logs. The request id is taken from `x-request-id` or generated, and echoed back. PII is scrubbed (see below).
3. CORS allow-list from `CORS_ORIGIN` (comma separated). Other origins get 403.
4. `cookie-parser`, then the JSON body parser (100 kb)
5. `GET /health` (process up) and `GET /ready` (runs `select 1` through the `pg` pool with a 2 s timeout; 503 `{status:"unavailable"}` when the database is unreachable)
6. `/api/v1` router:
   1. `GET /openapi.json` and `GET /docs` (Swagger UI)
   2. `GET /csrf`
   3. `csrfProtection` for every mutation below it
   4. the auth rate limiter on `/auth`
   5. feature routers: candidate, employer, public jobs/companies/stats/sitemap/logo, applications, typing, messaging/notifications/preferences, reviews/reports, admin and privacy
7. 404 handler and the central error handler. Every error leaves as `{ error: { code, message, fields? } }`; unknown errors become a generic 500 and are logged.

Config is validated with Zod at startup (`src/config.ts`). `server.ts` wires the real dependencies (JWKS key set, `pg` pool, storage, mailer) into `createApp` and handles SIGTERM/SIGINT gracefully. Tests inject a local key pair and in-memory profiles instead. Conventions shared by all endpoints (errors, auth, CSRF, rate limits) are in `docs/API.md`.

### Feature modules

| Module | Purpose |
|---|---|
| `src/routes/candidate.ts` | 7-step profile, autosave/patch, onboarding state, resume upload/verify, workspace, availability, saved jobs/searches, dashboard |
| `src/routes/employer.ts` | Company profile/logo, verification submission and risk signals, job CRUD + publish/pause/close/reopen, applicants, notes, resume snapshot, dashboard |
| `src/routes/public.ts` | Published jobs with FTS/facets/sorts, job detail, companies, live stats, sitemap and private-bucket logo streaming |
| `src/routes/applications.ts` | Eligibility, snapshotting, duplicate/concurrency handling, candidate list/detail/withdraw, history and conversation |
| `src/routes/typing.ts` | Anti-cheat typing attempts, server scoring, WPM/accuracy persistence |
| `src/routes/messaging.ts` | Conversations, messages, read state, notification centre and preferences |
| `src/routes/trust.ts` | Reviews (hired-only, one per application), reports and moderation signals |
| `src/routes/admin.ts` | KPIs, verification decisions, job/review moderation, report SLA resolution, user suspension, audit log |
| `src/routes/privacy.ts` | JSON export with a signed URL, 30-day deletion grace, cancel/restore, request history and consent |
| `src/features/*` | Shared row mappers, compatibility matching, audit writes, notification/email fan-out and request context |
| `src/worker.ts` | Advisory-locked loops for expired/stale jobs, saved-search alerts and deletion anonymisation |
| `src/storage.ts` | Supabase Storage client: signed URLs, upload/download and magic-byte/extension validation |

### Building blocks

| Module | Purpose |
|---|---|
| `src/openapi.ts` | `OpenApiRegistry`: `registry.for(router, mount)(doc, ...guards, handler)` mounts a route, runs its Zod `request` schemas through `validate()` after the guards, and adds it to the OpenAPI 3.1 document |
| `src/middleware/validate.ts` | `validate({ body, query, params })`. Parsed values go to `req.valid`; failures become 400 `validation_error` with `fields` |
| `src/middleware/rate-limit.ts` | `createRateLimiter` and the §10 presets (auth by IP; apply, messaging, reports and uploads by user) |
| `src/middleware/csrf.ts` | Signed double-submit CSRF tokens and the `csrfProtection` middleware |
| `src/auth/tokens.ts` | Supabase access-token verification (`jose`, JWKS, ES256/RS256, issuer, audience) |
| `src/auth/profiles.ts` | Loads `role`, `status` and `email_verified_at` from `public.profiles` |
| `src/auth/middleware.ts` | `requireAuth`, `requireActive`, `requireVerifiedEmail`, `requireRole`, `protect` |
| `src/redact.ts`, `src/logger.ts` | Scrubbing applied to every log line. Sensitive keys at any depth are dropped. Emails, Bearer tokens and JWTs are masked inside strings, and sensitive query values are masked in URLs. Bodies are never logged |

### Request flow for a protected route

```
request → helmet → pino-http (request id) → CORS → cookies/JSON
        → csrfProtection (cookie-authenticated mutations only)
        → [rate limiter] → requireAuth (JWT → profiles) → requireActive → requireRole → validate → handler
        → errors → central error handler → { error: { code, message, fields? } }
```

API tests: `pnpm --filter @remotebpo/api test` runs without a database. `test:integration` runs against the local Supabase stack with real tokens, and also runs in CI's `database` job.

## Shared (`packages/shared`)

Database enums from spec §6 as Zod schemas with inferred types, human-readable labels, the generated `Database` types (`src/database.types.ts`, from `pnpm db:types`; a test fails if the Zod enums drift from the Postgres enums), the `WeeklyAvailability` schema used by the availability grid (and later the compatibility score), and the API error/health response schemas.

## Database (`supabase/`)

Local Supabase stack via the CLI (root devDependency). Migrations run in order:

| Migration | Contents |
|---|---|
| `…0100_extensions_enums` | `pgcrypto`; every enum from §6 plus member_role, alert_frequency, review_status, report_target_type, data_request_type/status |
| `…0200_tables` | All §6 tables (uuid ids, `created_at`/`updated_at`), FKs, uniques (incl. `UNIQUE(job_id, candidate_id)`), CHECKs (salary range, ratings 1-5, monthly pay, score ranges) |
| `…0300_indexes` | GIN on `jobs.search`, `jobs.tools`, `jobs.required_languages`; the §6 btree indexes; FK/policy lookup indexes |
| `…0400_functions_triggers` | updated_at, signup → profile, status state machine + history, conversation on apply, duplicate-apply block, company rating, completeness, search vector, publish guard, append-only guard, report SLA |
| `…0500_rls` | Privilege narrowing, column-level write grants, RLS policies for every table |
| `…0600_storage` | Five private buckets (5 MB, MIME allow-lists) and `storage.objects` policies |

### Security model

- **RLS on every table.** Anything a policy doesn't allow is denied. Policies call `security definer` helpers (`is_admin`, `is_company_member`, `is_job_member`, `is_application_party`, `can_apply`, `can_review`, …), so membership checks do not recurse through RLS.
- **Privileges are narrowed before policies apply.**
  - `anon` may only `SELECT` jobs, companies and reviews.
  - `authenticated` may `SELECT` (filtered by RLS) and write only explicitly granted columns. Roles, account status, verification status, ratings, completeness, typing scores, snapshots and compatibility scores are therefore server-only.
- **Server-owned writes** go through the API with the service-role key, which bypasses RLS and never reaches the browser. Service-role status changes record the acting user through `set_config('app.actor_id', …)`.
- **Append-only tables.** `audit_log` and `application_status_history` are protected by a trigger that blocks UPDATE, DELETE and TRUNCATE for every role, including the service role and postgres. `UPDATE`/`DELETE` are also revoked. The only exception: history rows cascade away with their application when an account is deleted.
- **Application state machine** (FR-101) is enforced by `validate_application_status`:
  - Invalid transitions raise SQLSTATE `P0409`, which the API maps to HTTP 409.
  - With a user JWT, only the candidate can withdraw, and only the hiring team (owner or recruiter) can make any other change.
  - Every change writes a history row.

### Storage paths

| Bucket | Path | Who can read and write |
|---|---|---|
| `resumes` | `{user_id}/…` | The candidate |
| `avatars_logos` | `users/{user_id}/…` | The user |
| `avatars_logos` | `companies/{company_id}/…` | Company owners and recruiters |
| `verification_docs` | `{company_id}/…` | The owner uploads; admins read |
| `message_attachments` | `{conversation_id}/…` | Both parties |
| `exports` | `{user_id}/…` | The owner reads; only the worker writes |

Other people (for example an employer viewing a resume) get short-lived signed URLs that the API issues after an ownership check.

### Seed and tests

- **`seed.sql`** is idempotent: fixed or md5-derived ids and `ON CONFLICT DO NOTHING`. It walks applications through the real state machine, so the history comes from the triggers.
- **`seed-files.mjs`** uploads the PDFs that the seeded paths reference.
- **pgTAP tests** live in `supabase/tests/database`. `000_setup` installs helpers in a `tests` schema; every other file builds a fixture world inside a transaction and rolls it back.

## Operations

- **Worker**: `apps/api/src/worker.ts` runs `node dist/worker.js` and uses a Postgres advisory lock so only one replica performs each sweep: archive expired jobs, send saved-search alerts, and anonymise accounts whose 30-day deletion grace has ended.
- **Realtime**: messaging and notifications use Supabase Realtime subscriptions on the client, with the API as the writer. The UI also polls while a conversation is open as a fallback.
- **Containers/CI**: `apps/api/Dockerfile`, `apps/web/Dockerfile`, `docker-compose.yml`, and the GitHub Actions jobs for verify, database/pgTAP/integration, Playwright/axe and Docker builds. Deployment, secrets, backups, monitoring and incident response are in `docs/RUNBOOK.md`.
- **Known local limitation**: the database, pgTAP, integration and E2E suites require Docker (Supabase CLI). Unit tests, lint, typecheck and the production build run without it.
