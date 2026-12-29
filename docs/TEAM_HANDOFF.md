# RemoteBPO Hub — Team GitHub Handoff & Privacy Guide

**Updated:** 2026-12-08
**Remote:** `https://github.com/Team-HawkSmokes/BPOH` (branch: `main`)

---

## 1. Current Repository State

- **Branch:** `main`
- **Status:** Phase 12 complete and deployed to production (see section 5)

### Team Setup

```bash
git clone https://github.com/Team-HawkSmokes/BPOH.git
cd BPOH

# API environment
cp apps/api/.env.example apps/api/.env

# Web environment
cp apps/web/.env.example apps/web/.env.local
```

Fill in all values from the `.env.example` files before running the stack.

---

## 2. What Was Delivered (Phase 1 → Phase 12)

- **Phase 1–3B:** Baseline platform (auth, jobs, candidates, employers, applications).
- **Phase 3C–12:** Full feature build including:
  - Candidate onboarding (7-step autosave)
  - Employer company / verification / job lifecycle
  - Public stats, FTS, job browsing
  - Applications state machine (10 employer/admin edges, candidate withdraw)
  - Typing anti-cheat validation
  - Messaging, notifications, reviews, reports, admin, privacy, security modules
- **Hardening:** CSRF, rate limits, error shape `{error:{code,message,fields}}`, request IDs, pino PII redaction, httpOnly/Secure/SameSite=Lax cookies, 5-failure lockout / 15-min window.
- **Ops:** Dockerfiles + compose, CI (audit, e2e, containers/Trivy), docs (`RUNBOOK.md`, `SECURITY.md`, `REQUIREMENTS_MATRIX.md`, `DESIGN-DIFF.md`, `DECISIONS.md`, `API.md`, `README.md`).
- **E2E:** Playwright suite (`e2e/`, 34 tests).
- **UX:** Loading skeletons on `/jobs`, `/companies`, `/candidate/applications`.

### Final Verification (all green)

| Check | Result |
|---|---|
| Lint | ✅ 0 errors |
| Typecheck | ✅ 0 errors |
| Tests | ✅ 0 failures |
| `pnpm audit` | ✅ 0 vulnerabilities |
| Build | ✅ Success |
| Browser `/` | ✅ 200, no console errors |
| `/jobs` | ✅ 200 |
| Job/company 404 (no DB) | ✅ Expected |
| Lighthouse `/` | ✅ a11y / best-practices / SEO all 1.0, no failures |

---

## 3. Security / Privacy Rules for the Team

1. **Never commit real secrets.** Only `.env.example` files are tracked.
2. Real `.env` files, Supabase keys, DB credentials, API keys must stay **local** or shared via secure channels.
3. Generic auth errors; no user enumeration; PII redaction in logs; append-only audit logs; RLS enforced.
4. Never commit database dumps, session cookies, or user data containing PII.

---

## 4. Personal Privacy Data / Files You Must Share (and NOT commit)

Please personally share or securely send the following to collaborators / your team:

| # | File / Data | Purpose |
|---|---|---|
| 1 | `apps/api/.env` (live values) | Supabase anon + **service_role** keys, JWT secret, DB URLs, mail/API keys |
| 2 | `apps/web/.env.local` (live values) | Supabase web keys, auth callback URLs, analytics keys |
| 3 | Local DB backups / SQL dumps | Schema + data restore |
| 4 | Supabase project credentials | Dashboard / DB access |
| 5 | Test/dev user PII data | Candidate/employer/message data |
| 6 | Session tokens / cookies (`rb_access`, `rb_refresh`) | Auth debugging only — never commit |

**Recommended:** share via encrypted channel / password manager / team secret store (e.g. GitHub Encrypted Secrets).

---

## 5. Production (live since 2026-12-08)

```
Browser ──► Vercel (apps/web) ──/api/backend/*──► Render (apps/api) ──► Supabase (Postgres, Auth, Storage)
                                                        └──► Resend (email over HTTPS)
```

| Part | Where | Notes |
|---|---|---|
| Web | https://bpoh-two.vercel.app (Vercel project `bpoh`, root `apps/web`) | Auto-deploys from `main` |
| API | https://bpoh-api.onrender.com (Render service `bpoh-api`, Docker) | Health: `/ready`. `/` returns 404 on purpose. Free plan: sleeps after idle, first request about 50 s |
| DB | Supabase project `bynanlwunqigbjsfvjem` | Migrations already applied. Ask the project owner for a dashboard invite |
| Email | Resend, `EMAIL_PROVIDER=resend` | Render free plan **blocks SMTP**, so don't use Gmail/SMTP there |

**How to get access:** ask the maintainer for an invite to the Vercel team, Render workspace, Supabase project and Resend account. Secrets live only in those dashboards. Never put them in git or chat.

**Shipping a change:** open a PR → merge to `main` → Vercel and Render both redeploy automatically. A new migration in `supabase/migrations/` must be pushed separately (`supabase link --project-ref bynanlwunqigbjsfvjem && supabase db push`) **before** merging code that needs it.

**Env vars:** see `apps/api/.env.example` and `apps/web/.env.example`. `COOKIE_SECRET` must be identical on Render and Vercel. `WEB_URL` and `CORS_ORIGIN` (Render) must equal the exact web origin.

**Do not** apply `render.yaml` as a Blueprint: the API service already exists, so it would create a duplicate.

## 6. Known Limitations / Open Gaps

| Gap | Effect | Fix |
|---|---|---|
| No custom domain | Resend only delivers to the account owner's address, so other users get no verify email | Buy a domain, verify it in Resend, set `EMAIL_FROM=no-reply@<domain>` |
| No worker service | Job expiry, saved-search alerts and deletion anonymisation never run | Render Background Worker, start `node dist/worker.js`, same env as the API (paid plan) |
| API on free plan | Cold starts of about 50 s | Upgrade to Starter |
| Supabase free plan | No point-in-time recovery | Upgrade before real users |

- ~~Docker / Supabase / Postgres were unavailable in the build environment.~~ Resolved in Phase 13 (2026-12-07): migrations, `db:reset`, pgTAP, API integration (now covering every OpenAPI route against the seeded stack), and the Playwright suite in desktop Chromium and mobile WebKit all run against the local stack. The fixes are listed in `docs/DECISIONS.md` (2026-12-07 rows).
- Still open: a staging deploy has not been run, and the in-memory rate limiter needs a shared store before the API runs with more than one replica.

---

## 7. Suggested Next Phase Workflow for the Team

1. Branch naming: `phase-13-<feature>`, e.g. `phase-13-realtime-messaging`.
2. Read `docs/BUILD_SPEC.md`, `docs/REQUIREMENTS_MATRIX.md`, `docs/DECISIONS.md`.
3. Run full verification before opening PRs:

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm audit && pnpm build
```

4. Open PR against `main`.

---

*RemoteBPO Hub — Phase 12 completion handoff. Generated for team GitHub collaboration.*
