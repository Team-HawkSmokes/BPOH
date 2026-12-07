# RemoteBPO Hub

A trust-first job marketplace for remote BPO roles. The full specification is in [docs/BUILD_SPEC.md](docs/BUILD_SPEC.md).

> Status: Phase 12. All product phases (3C–12) are implemented: candidate and employer workspaces, public marketplace, applications, typing test, messaging, notifications, reviews, reports, admin console, privacy, hardening, Docker and CI. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/RUNBOOK.md](docs/RUNBOOK.md) and [docs/DECISIONS.md](docs/DECISIONS.md).

## Prerequisites

- Node.js 22+ (developed on Node 24)
- pnpm 12 (`corepack enable` picks up the version pinned in `package.json`)
- Docker Desktop (running) for the local Supabase stack. The Supabase CLI is a root devDependency (`pnpm exec supabase`), so no global install is needed.

## Run locally

```bash
pnpm install

# 1. Local Supabase (Postgres, Auth, Storage, Realtime in Docker). First run pulls images.
pnpm db:start
pnpm db:reset          # applies migrations + seed, then uploads the seeded PDFs

# 2. Local env files (gitignored). Copy the examples, then paste the values printed by
#    `pnpm db:status -o env`: DB_URL -> DATABASE_URL, API_URL -> SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL,
#    SERVICE_ROLE_KEY -> SUPABASE_SERVICE_ROLE_KEY (apps/api only),
#    ANON_KEY -> SUPABASE_ANON_KEY (apps/api) and NEXT_PUBLIC_SUPABASE_ANON_KEY (apps/web).
#    Email defaults to SMTP on the stack's Mailpit (127.0.0.1:54325); no email API key is needed locally.
#    Set COOKIE_SECRET (32+ characters) in apps/api/.env; the API refuses to start without it:
#    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local

pnpm dev
```

| Service | URL |
|---|---|
| Web (Next.js) | http://localhost:3000 |
| UI kit (dev only) | http://localhost:3000/ui-kit |
| Layout previews (dev only) | http://localhost:3000/ui-kit/layouts/{public,candidate,employer,admin} |
| API health | http://localhost:4000/health |
| API readiness (checks the database) | http://localhost:4000/ready |
| API docs (Swagger UI) | http://localhost:4000/api/v1/docs |
| Supabase Studio (local) | http://127.0.0.1:54323 |
| Supabase API (local) | http://127.0.0.1:54321 |
| Postgres (local) | postgresql://postgres:postgres@127.0.0.1:54322/postgres |
| Mailpit inbox (every email the API sends locally) | http://127.0.0.1:54324 |

## Scripts (run from the repo root)

| Command | What it does |
|---|---|
| `pnpm dev` | Starts web and api in watch mode |
| `pnpm build` | Production build of every package |
| `pnpm lint` | ESLint (Next.js + jsx-a11y rules for web; typescript-eslint for api/shared) |
| `pnpm typecheck` | `tsc --noEmit` in every package |
| `pnpm test` | Vitest in every package (web uses React Testing Library + axe); no Docker needed |
| `pnpm db:start` / `db:stop` / `db:status` | Start, stop or inspect the local Supabase stack |
| `pnpm db:reset` | Recreate the local database from migrations + `supabase/seed.sql`, then upload seeded files |
| `pnpm db:test` | pgTAP suite: RLS per role, status machine, triggers, search plan, storage policies |
| `pnpm --filter @remotebpo/api test:integration` | API auth against the local stack: middleware with real Supabase tokens, register/verify/login, lockout, reset, sessions, MFA, emails via Mailpit (needs `db:start` + `db:reset`) |
| `pnpm db:types` | Regenerate `packages/shared/src/database.types.ts` from the local schema |
| `pnpm e2e` | Playwright journeys and axe scans against a seeded stack (see below) |
| `pnpm e2e:install` | Install Chromium (desktop project) and WebKit (mobile project) for Playwright (once per machine) |

### End-to-end tests

```bash
pnpm db:start
pnpm db:reset
pnpm build
pnpm e2e:install
pnpm e2e
```

The suite signs in with seeded accounts, applies to a job, checks the employer view, opens each role's workspace and runs axe on the core public pages at 375 and 1440. It runs two projects, desktop Chromium and mobile WebKit (iPhone 13). It starts the built API and the standalone web server itself (`pnpm --filter @remotebpo/web start` runs `apps/web/scripts/start-standalone.mjs`, the same server the Docker image runs), so run `pnpm build` after code changes; set `E2E_BASE_URL` to target staging instead. Reports go to `playwright-report/` and `test-results/`, which are git-ignored. CI runs it in the `e2e` job.

### Docker

```bash
pnpm db:start && pnpm db:reset
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose up --build
```

This builds the API, worker and web images (multi-stage, non-root, production dependencies only). Supabase stays on the host and is reached through `host.docker.internal`. See [docs/RUNBOOK.md](docs/RUNBOOK.md) for staging/production deployment, secrets, backups and incident response.

## Seed accounts (local development only)

All seeded accounts use the password **`RemoteBpo!2026`**. They exist only in your local database; never reuse them anywhere else.

| Role | Email | Notes |
|---|---|---|
| Admin | admin@remotebpo.test | Admin console |
| Employer | employer.cloudstaff@remotebpo.test | Cloudstaff Pro (verified) |
| Employer | employer.nexacare@remotebpo.test | NexaCare Solutions (verified) |
| Employer | employer.vertex@remotebpo.test | Vertex Global (verified) |
| Employer | employer.brightline@remotebpo.test | Brightline Outsourcing (verification pending, draft jobs only) |
| Candidate | candidate01@remotebpo.test … candidate12@remotebpo.test | Alex Rivera is candidate01 (no typing score yet, as in the design); candidate10 and candidate12 have incomplete profiles |

Seeding is local-only: `pnpm db:reset` refuses a linked hosted project, and `supabase/seed.sql` aborts unless it runs on the local CLI stack with no non-`@remotebpo.test` accounts.

### Trying the auth API locally

Register through `POST /api/v1/auth/register` (Swagger UI at `/api/v1/docs`), open the confirmation email in Mailpit (http://127.0.0.1:54324), and send the link's `token` to `POST /api/v1/auth/verify-email`. Then `POST /api/v1/auth/login` returns the session. Five wrong passwords for an email or from an IP lock sign-in for 15 minutes; `pnpm db:reset` clears the attempts. On Windows, if the API exits with `EACCES` on port 4000, the port is in a reserved range (`netsh int ipv4 show excludedportrange protocol=tcp`): set `PORT` (and `API_URL`) in `apps/api/.env` to a free port such as 4100.

The seed contains 41 jobs (30 published, plus draft, paused, closed and archived), applications in every status with history, conversations, reviews, reports, notifications and typing passages.

## Repository layout

```
apps/web          Next.js 15 App Router + Tailwind v4 (design tokens, UI kit, layouts)
apps/api          Express 5 API (/health, /ready, /api/v1) and the background worker
packages/shared   Zod schemas, enums, labels, compatibility/typing scoring, shared types
supabase/         Supabase CLI project: migrations, seed, pgTAP tests
e2e/              Playwright journeys and axe checks
design-reference/ Figma Make export: visual source of truth
docs/             Spec, decisions, design diff, architecture, API, runbook
```

## Conventions

- Conventional Commits on feature branches; never commit directly to `main`.
- Only `.env.example` files are committed. The Supabase service-role key is server-only (`apps/api`).
- Record ambiguity resolutions in [docs/DECISIONS.md](docs/DECISIONS.md) and visual deviations in [docs/DESIGN-DIFF.md](docs/DESIGN-DIFF.md).
