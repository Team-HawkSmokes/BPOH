# Runbook

Operational guide for RemoteBPO Hub (BUILD_SPEC Phase 12). It describes how to run the stack, deploy it, and respond when something breaks. Local development is in the [README](../README.md); decisions and trade-offs are in [DECISIONS.md](./DECISIONS.md).

For the live deployment (Supabase, Vercel, Render: names, owners, migrations, backups and what to do when something breaks) see [PRODUCTION_OPERATIONS.md](./PRODUCTION_OPERATIONS.md).

## 1. Topology

| Component | Runtime | Notes |
|---|---|---|
| `apps/web` | Next.js 15, Vercel or the web container | Server components call the API over the private network; the browser only calls same-origin `/api/backend/*` |
| `apps/api` | Express 5 container (Render/Railway/Fly.io) | `/health` and `/ready`; OpenAPI at `/api/v1/docs` |
| `apps/api` worker | Same image, `node dist/worker.js` | Advisory-locked loop: job expiry, saved-search alerts, deletion anonymisation |
| Supabase | Hosted project | Postgres, Auth, Storage, Realtime. The API uses the service-role key; it never reaches the browser |
| Email | Resend or SMTP | Verification, reset, status changes, alerts and moderation outcomes |

The API must be reachable from the web server (SSR and proxy). It does **not** need to be reachable from the public internet if the web app proxies everything, but `/health` and `/ready` are useful to the platform.

## 2. Secrets

| Variable | Where | Notes |
|---|---|---|
| `DATABASE_URL` | API + worker | Supabase pooler URL in production. API: transaction pooler (port 6543, `?pgbouncer=true` if required). Worker: **session pooler (port 5432)**, because it uses `pg_try_advisory_lock` |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | API + worker | Service role is server-only. Rotate it if it ever appears in a log or bundle |
| `COOKIE_SECRET` | API + web | 32+ random characters, identical on both. Rotating it invalidates CSRF tokens and signed cookies |
| `RESEND_API_KEY` or `SMTP_*` | API + worker | Set `EMAIL_PROVIDER` accordingly |
| `REQUIRE_EMAIL_VERIFICATION` | API | Default `true`. `false` skips the emailed link, so addresses are unproven: test/demo only |
| `CORS_ORIGIN` | API | Comma-separated web origins. Must include the exact production origin (scheme + host) |
| `WEB_URL` | API | Used in email links |
| `API_URL` | Web | Private API base URL; the browser never sees it |
| `NEXT_PUBLIC_SITE_URL` | Web build | Canonical URL for sitemap, robots and metadata |

Store secrets in the platform's secret manager, not in the image or the repository. `apps/api/.env.example` and `apps/web/.env.example` list every value.

## 3. Local stack

```bash
pnpm install
pnpm db:start
pnpm db:reset
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
# fill COOKIE_SECRET and the Supabase keys printed by `pnpm db:status -o env`
pnpm dev
```

Containerised run (Supabase stays on the host so the CLI keeps managing it):

```bash
pnpm db:start
pnpm db:reset
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose up --build
```

`docker compose` reaches the host stack through `host.docker.internal` (the compose file adds `host-gateway` for Linux). Web: http://localhost:3000, API: http://localhost:4000.

## 4. Deploy

### 4.1 Database

1. Create separate **staging** and **production** Supabase projects. Never point staging at production data.
2. Link the CLI once per environment: `pnpm exec supabase link --project-ref <ref>`.
3. Review the migration diff, then apply: `pnpm exec supabase db push`.
4. Do **not** run `pnpm db:reset` or `supabase/seed.sql` against a hosted project: both guard against it on purpose.
5. Regenerate types and commit if the schema changed: `pnpm db:types`.
6. Create the five private buckets and their policies through the migrations. Confirm storage limits (5 MB) and MIME allow-lists in the dashboard.
7. Enable database backups and point-in-time recovery on the production project (Supabase Pro plan feature). Record the retention period here: **____ days**.

### 4.2 API and worker

1. Build the image from `apps/api/Dockerfile` (multi-stage, non-root, production dependencies only).
2. Deploy the image to the API host. Set every API/worker secret from §2.
3. Run the same image with `node dist/worker.js` for the worker. Run **one** worker replica unless you have reviewed the advisory lock; the lock prevents duplicate runs but extra replicas add little.
4. Health checks: `/health` for liveness, `/ready` for database readiness. Do not route traffic until `/ready` returns 200.
5. Confirm `GET /api/v1/docs` loads and `POST /api/v1/auth/register` is rate limited (10/min/IP).

### 4.3 Web

1. Deploy `apps/web` to Vercel (recommended) or build `apps/web/Dockerfile` for a container host.
2. Set `API_URL` to the API's private URL and `NEXT_PUBLIC_SITE_URL` to the public origin. Rebuild after changing a `NEXT_PUBLIC_*` value (it is baked into the bundle).
   Set `TRUST_PROXY_HEADERS=true` on Vercel or behind a proxy that overwrites `X-Forwarded-For`/`X-Real-IP`, so the API's per-IP sign-in limit and lockout count each visitor. Leave it unset when the web server is reachable directly (clients could otherwise choose their own address).
3. Verify the security headers on the deployed origin:

```bash
curl -sI https://app.example.com/ | grep -Ei 'content-security-policy|strict-transport|referrer-policy|x-frame|x-content-type'
```

4. Point OAuth redirect URLs (if enabled later) and Supabase Auth's site URL at the production origin.

## 5. Release checklist

- [ ] CI green: lint, typecheck, unit tests, pgTAP, API integration, Playwright, Docker builds.
- [ ] Migrations reviewed and applied to staging; `pnpm db:types` has no diff.
- [ ] Staging smoke: home, search, job detail, candidate apply, employer status change, admin take-down.
- [ ] axe checks pass on home, search, job detail and company page at 375 and 1440.
- [ ] Lighthouse ≥ 90 (performance, accessibility, SEO) on home, job detail and company page.
- [ ] Email deliverability checked (SPF, DKIM, DMARC on the sending domain).
- [ ] Backup/restore drill completed for staging (see §7).
- [ ] Rollback image/tag recorded.

## 6. Monitoring and logs

- **Request IDs**: every response has `x-request-id`. The API logs it with the route, status and duration. Ask users for it in support tickets (the error page shows the digest when available).
- **PII redaction**: pino serializers drop passwords, tokens and sensitive keys, and mask emails/JWTs inside strings. Do not add request-body logging.
- **What to alert on**:
  - `/ready` failing for 2 minutes (database or pooler issue).
  - 5xx rate > 1% for 5 minutes.
  - Login `429` spike (credential stuffing) or a single IP/email hitting lockout repeatedly.
  - Report SLA: `overdueReports > 0` for 1 hour (the admin overview surfaces it).
  - Worker not completing a loop (no `worker` heartbeat/log line for 10 minutes).
  - Email bounces/complaints above the provider threshold.
- **Where to look**: platform logs for API/worker, Vercel logs for the web server, Supabase logs for Postgres/Auth/Storage, and the in-app audit log for moderation actions.

## 7. Backups and restore

1. Supabase takes daily backups (retention depends on plan) and supports PITR on paid plans.
2. Before a risky migration, take a manual backup or note the PITR timestamp.
3. Restore drill (staging): restore the latest backup into a fresh project, point a staging API at it, run `pnpm db:test`-style smoke checks plus login, search and apply.
4. Storage objects are backed up separately from Postgres. Confirm the bucket backup/export process before launch; an export of Postgres alone will leave resume/document paths dangling.

## 8. Security operations

- **Dependency scanning**: CI builds both images; run `pnpm audit --prod` and a Trivy scan of the built images before promoting a release (add the scanner to the deploy pipeline or run locally: `trivy image remotebpo-api:<tag>`).
- **WAF / bot protection**: put the web origin behind the platform WAF (Vercel Firewall or Cloudflare). Rate-limit `/login`, `/register`, `/forgot-password` and `/api/backend/auth/*` at the edge as well as in the API.
- **Key rotation**: rotate `COOKIE_SECRET` and the service-role key on a schedule and after any suspected exposure. Rotating `COOKIE_SECRET` signs everyone out of CSRF/session cookies; schedule it in a maintenance window.
- **Suspension**: admins suspend accounts from `/admin/users`; suspension deletes the user's sessions immediately. Use the audit log to review who acted and why.
- **Data requests**: exports are signed URLs that expire; deletion has a 30-day grace period and can be cancelled from settings. The worker anonymises expired deletions.
- **Uploads**: resumes and verification documents are private, size-limited (5 MB) and checked by extension, MIME and magic bytes. Never make a bucket public.

## 9. Incident response

1. **Triage**: check `/ready`, recent deploys, error rate and the request ID from the report.
2. **Contain**: if the API is compromised or leaking data, revoke the service-role key, rotate `COOKIE_SECRET`, suspend affected accounts and disable the worker.
3. **Preserve evidence**: export the relevant audit rows and platform logs before rotating or deleting anything.
4. **Communicate**: use the status page/email template; do not speculate about candidate data in public.
5. **Recover**: restore from backup if data integrity is in doubt, redeploy the last known-good image, and re-run the smoke checklist.
6. **Review**: write a short post-incident note (timeline, impact, root cause, follow-ups) and add missing tests or alerts.

## 10. End-to-end tests

The Playwright suite needs a freshly seeded local stack:

```bash
pnpm db:start
pnpm db:reset
pnpm build
pnpm e2e:install   # once per machine
pnpm e2e
```

It covers public search/detail/JSON-LD, titles, a candidate apply, the employer view of that applicant, session state on public pages (header, job match, silent refresh), role dashboards, and axe scans on core public pages at 375 and 1440. Each test runs in desktop Chromium and mobile WebKit; `pnpm e2e:install` installs both. Playwright starts the built API (`node dist/server.js`) and the Next.js standalone server through `apps/web/scripts/start-standalone.mjs`, which copies `.next/static` and `public/` next to `server.js`, loads `apps/web/.env.local` if present and listens on `localhost:3000` (`WEB_HOST`/`PORT` override). `next start` is not used because it does not support `output: 'standalone'`. On Windows the script also repairs package links that Next.js writes as file symlinks in the standalone folder. CI runs the same suite in the `e2e` job and uploads the report on failure. Set `E2E_BASE_URL` to run against a deployed staging environment instead of local servers.

## 11. Rollback

- **Web**: promote the previous Vercel deployment or redeploy the previous image tag.
- **API/worker**: redeploy the previous image tag. The API is stateless; the worker is safe to restart.
- **Database**: migrations are forward-only. If a release must be reverted, deploy the previous app version only if it is compatible with the new schema; otherwise restore the pre-release backup/PITR point. Never edit an applied migration.
