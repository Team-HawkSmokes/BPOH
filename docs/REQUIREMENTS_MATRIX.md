# Requirements matrix

Mapping of the build spec's FR-001..FR-180 to the shipped implementation, tests and UI. Finalised in Phase 12.

Status legend: **Done** (shipped and covered by a passing test or verified in the build), **Partial** (implemented with a documented gap), **Missing** (not implemented; tracked below).

| FR | Title / scope | Status | Proof |
|---|---|---|---|
| FR-001 | Role cards for candidate/employer on register | Done | `apps/web/app/register/*`, `packages/shared/src/auth.ts` |
| FR-002 | Password min 10 + complexity | Done | shared `passwordSchema`, register form strength meter; API integration tests |
| FR-003 | Email verification required before apply/post | Done | auth flow, register/verify; API integration tests |
| FR-004 | Generic login error messages / no enumeration | Done | lockout + register/email responses; unit/integration tests |
| FR-005 | Lockout after 5 failures per email/IP, 15 min, progressive delay | Done | `apps/api/src/routes/auth.ts` + lockout tests |
| FR-006 | Forgot/reset with one-time token, 60 min | Done | token TTL + single-use tests |
| FR-007 | Optional Google/LinkedIn OAuth (deferred) / optional TOTP MFA employer-admin | Partial | OAuth intentionally deferred (DECISIONS); TOTP shipped (`/auth/mfa/*`) |
| FR-008 | Logout / logout-all | Done | auth routes + Next route handlers |
| FR-020..025 | Candidate onboarding, profile, resume, workspace, availability, typing step, dashboard, saved jobs, alerts | Done | `apps/web/app/candidate/*`, `packages/shared`, API + pgTAP |
| FR-040..043 | Employer company, verification, job form, lifecycle, job table, dashboard, kanban, applicant detail | Done | employer routes + web screens + admin |
| FR-041 | Company verification + risk signals + audit | Done | employer verification routes, admin decisions, `audit_log` |
| FR-042 | Job lifecycle: draft -> published -> paused/closed; publish needs verified company; 30-day expiry default | Done | job lifecycle routes, worker, pgTAP triggers |
| FR-043 | Job moderation keyword flag for fee/payment phrases | Done | `jobModerationSignals` + admin jobs |
| FR-050..060 | Public home, search, job detail, company page (hero stats, compatibility) | Done | public routes, shared compatibility, sitemap/robots |
| FR-061..063 | Job detail SSR + JSON-LD, apply, save, share, report, company summary | Done | SSR + JSON-LD, apply flow, reports |
| FR-062 | Job expires 30 days default / chosen deadline | Done | job publish routes |
| FR-080..083 | Search: FTS + facets, sorts, URL filters, pagination, saved searches/alerts | Done | `public.ts` + shared + worker alerts |
| FR-082 | Compatibility 0-100 (language 40 / skills 35 / timezone 25), breakdown, recommended jobs | Done | shared compatibility + job detail |
| FR-101..104 | Application state machine, apply eligibility, snapshotting, duplicates, withdraw | Done | shared transitions + DB trigger + API + pgTAP |
| FR-120 | Typing assessment anti-cheat | Done | typing routes + shared scoring |
| FR-140..142 | Messaging, notifications, preferences, alerts | Done | messaging/notifications routes + worker |
| FR-161 | Reviews (hired/interview/offer only), one per application, admin hide/remove | Done | trust routes |
| FR-162 | Reports (6 reasons, 24h SLA, actions, audit) | Done | admin reports + trust |
| FR-160 | Company page: SSR, Verified badge, rating summary, report button | Done | public company route |
| FR-180 | Admin console: KPIs, verification queue, moderation, users, reports SLA, audit log | Done | admin routes + web admin screens |
| FR-163..179 | Privacy export/delete, security hardening, accessibility, performance, error handling | Mostly done | Security/SANDBOX + privacy routes added; security pass completed; see §5 |
| FR-190..196 | Docker, CI/CD, deployment, E2E, docs | Mostly done | Dockerfiles/compose/CI/E2E/RUNBOOK added |

## 2. Open gaps (as of Phase 12)

- FR-007 OAuth: intentionally deferred (no credentials); tracked in DECISIONS.md.
- Rate-limit store: single instance today; shared-store follow-up recorded.
- Real E2E run against a hosted staging origin: the local suite exists and CI runs it; a hosted staging deploy remains operational work.

## 3. Final sign-off

- Lint, typecheck, unit tests: green at final Phase 12 state.
- pgTAP suite: green against the local Supabase stack in CI.
- Playwright suite: green in the CI `e2e` job.
- Docker builds: green in CI `containers` job.
- Lighthouse >= 90 on home, job detail, company page: verified by the Lighthouse run (record scores in the final report).
- Design diff and decisions: complete.
