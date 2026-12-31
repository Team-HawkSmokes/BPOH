# Production operations

How to run and fix the live deployment. [RUNBOOK.md](RUNBOOK.md) is the general guide; this file is the concrete one for what is deployed now. Costs and limits: [COST_AND_MONITORING.md](COST_AND_MONITORING.md).

Status: 2026-12-11. Owner: Suvethica (DevOps). Update this file when a service, owner or URL changes.

## 1. Where everything lives

| Part | Service | Name / URL | Owner |
| --- | --- | --- | --- |
| Database, Auth, Storage | Supabase, org `Team-HawkSmokes`, Singapore, Free | project `remotebpo-hub`, ref `bynanlwunqigbjsfvjem` | Suvethica (Owner), Sachin (Owner) |
| Web | Vercel, Hobby | `https://bpoh-two.vercel.app` | Dumidu |
| API | Render, Free | service `bpoh-api`, `https://bpoh-api.onrender.com` | Dumidu |
| Worker | Not deployed (lead's decision, 2026-12-11: not needed for now) | none | none |
| Email | Resend (`EMAIL_PROVIDER=resend`), Free, test mode | set in the Render service environment | Dumidu |
| Uptime | UptimeRobot, Free | monitors "BPOH web" and "BPOH API ready" (`/ready`), 5 min, email alerts | Suvethica |
| Code and CI | GitHub `Team-HawkSmokes/BPOH` | Actions workflow `CI` | Sachin |

Secrets are never in Git or chat groups. They live in the Render and Vercel dashboards and, for the database owner, in a private file on her laptop (`~/bpoh-supabase-secrets.env`, mode 600).

Database connection strings:

| Used by | Supabase pooler | Port | Why |
| --- | --- | --- | --- |
| API (`bpoh-api`) | Transaction pooler | 6543 | Many short queries |
| Worker (when deployed) | **Session pooler** | **5432** | The worker uses `pg_try_advisory_lock`, a session lock that does not hold reliably through the transaction pooler |
| Backups, migrations from a laptop | Session pooler | 5432 | `pg_dump` and `psql` need a session |

Direct connections (`db.<ref>.supabase.co`) are IPv6 only on the Free plan, so use the poolers. If the database password contains special characters, URL-encode them in connection strings (`%` becomes `%25`).

## 2. Applying new database migrations

Only the database owner does this, after the PR with the migration is merged to `main`. Never edit a migration that is already applied.

```bash
cd ~/BPOH
git checkout main
git pull
# 1. Back up first (section 3)
# 2. Preview: lists only the migrations that are not applied yet
(set -a; . ~/bpoh-supabase-secrets.env; pnpm exec supabase db push --remote --dry-run)
# 3. Apply, then answer Yes
(set -a; . ~/bpoh-supabase-secrets.env; pnpm exec supabase db push --remote)
# 4. Check: every Local version has the same Remote version
(set -a; . ~/bpoh-supabase-secrets.env; pnpm exec supabase migration list --remote)
```

The first time on a new laptop, run `pnpm exec supabase login` and `(set -a; . ~/bpoh-supabase-secrets.env; pnpm exec supabase link --project-ref bynanlwunqigbjsfvjem)`.

Rules:

- `--remote` is required. Without it, Supabase CLI 3.x targets the local stack.
- Never run `pnpm db:reset` or `supabase/seed.sql` against the hosted project.
- After a push, open Supabase **Advisors** and check there are no new errors, and tell the API owner if the release also needs an API redeploy.
- `db push` does not apply the `[auth]` settings in `supabase/config.toml`. If they change, set them by hand in **Authentication → Sign In / Providers**.

Auth settings applied by hand on 2026-12-04 and 2026-12-07 (keep them in line with `config.toml`): new user sign-ups off (the API creates users through the admin API), confirm email on, minimum password length 10 with lower, upper, digits and symbols, Site URL `https://bpoh-two.vercel.app`, redirect URL `https://bpoh-two.vercel.app/**`.

## 3. Backups (manual, Free plan)

The Supabase Free plan has **no automatic backups**. Until the project moves to Pro, take a manual backup:

- before every migration (section 2), and
- once a week, and before any risky manual change.

What is backed up: the **data** in the `public`, `auth` (users) and `storage` (file metadata) schemas. The **schema** is not needed: it is rebuilt from `supabase/migrations` in Git.
What is **not** backed up: the uploaded **files** themselves (resumes, logos, documents) live in Supabase Storage, outside the database. Moving to Supabase Pro is the real fix for both.

### One-time setup (Ubuntu)

`pg_dump` must be version 17 or newer (the project runs Postgres 17). Ubuntu 24.04 ships 16, so use the PostgreSQL apt repository:

```bash
sudo apt install -y postgresql-common
sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-client-17
pg_dump --version            # must say 17.x
mkdir -p ~/bpoh-backups && chmod 700 ~/bpoh-backups
```

`supabase db dump` is not used here because it needs Docker.

### Take a backup

```bash
(set -a; . ~/bpoh-supabase-secrets.env; pg_dump "$DATABASE_URL_WORKER" \
  --data-only --schema=public --schema=auth --schema=storage \
  --exclude-table-data=auth.schema_migrations \
  --exclude-table-data=storage.migrations \
  --exclude-table-data=storage.buckets \
  --file ~/bpoh-backups/bpoh-$(date +%Y%m%d-%H%M).sql)
ls -lh ~/bpoh-backups
```

`storage.buckets` is excluded because the migrations create the buckets. The file contains user emails and password hashes: keep it only in `~/bpoh-backups`, never in Git, chat or a shared drive. Keep the last 4 files and delete older ones.

### Restore

Restore into an **empty** project only, never over the live one while it has data.

1. Create a new Supabase project (the Free plan allows 2 active projects), Singapore.
2. Link to it and push the migrations (section 2, with the new ref).
3. Load the data. `session_replication_role = replica` stops triggers (for example `handle_new_user`) from creating duplicate rows, and `--single-transaction` means a failure leaves nothing half-restored:

```bash
psql "<new project's session pooler URL, port 5432>" \
  --single-transaction -v ON_ERROR_STOP=1 \
  -c 'SET session_replication_role = replica' \
  -f ~/bpoh-backups/bpoh-YYYYMMDD-HHMM.sql
```

4. Compare row counts of `auth.users`, `public.profiles` and `public.jobs` with the source.
5. Point the API (Render) and the web (Vercel) at the new project only after the counts match, and reapply the auth settings from section 2.

Tested on 2026-12-08 with PostgreSQL 17 on a Supabase-like test database: all row counts matched, the user trigger did not create duplicates, sequences continued correctly, and a second restore into a non-empty database failed without changing anything. Do one real restore test into a second free project before relying on it.

## 4. Routine checks

Daily (2 minutes):

- UptimeRobot: all monitors Up.
- Render: `bpoh-api` Live; no restarts or error bursts in **Logs**.
- GitHub Actions: last `CI` run on `main` green, except known Playwright issues.

Weekly:

- Supabase **Advisors** (Security and Performance) and **Usage** (database size against 500 MB, storage against 1 GB, egress against 5 GB).
- Take the weekly backup (section 3).
- The Supabase Free plan pauses a project after 1 week without activity. The UptimeRobot check on the API `/ready` (it runs a database query) keeps it active. It also keeps the Render Free API awake (no 15-minute spin-down).

## 5. When something breaks

| Symptom | Check | Fix |
| --- | --- | --- |
| Website down (UptimeRobot "BPOH web" Down) | Vercel → project → Deployments: last deployment failed? | Promote the previous good deployment. Check Vercel status page |
| Pages load but data is missing or errors | `/ready` on the API; Render logs for `bpoh-api` | Redeploy the last good commit on Render. Check `API_URL` on Vercel |
| API slow on the first request (about 1 minute) | UptimeRobot "BPOH API ready": was it paused or down? | Render Free spins down after 15 minutes idle. Keep the UptimeRobot monitor running |
| API `/ready` returns 503 | Supabase dashboard: project status | If **Paused**: open the project and click **Restore** (takes a few minutes). If healthy: check `DATABASE_URL` and the database password on Render |
| Login or registration fails | Supabase → Authentication → Logs; Render API logs | Check `CORS_ORIGIN` is exactly `https://bpoh-two.vercel.app`, `COOKIE_SECRET` is identical on Render and Vercel, Site URL in Supabase |
| No emails (verification, reset) | Resend dashboard → Emails / Logs; Render API logs | Resend test mode (no verified domain) only sends to the Resend account owner's email. Verify a domain in Resend. Also check `RESEND_API_KEY`, `EMAIL_FROM` and the 100 per day limit |
| Expired jobs stay published, no job alert emails, account deletions not processed | Expected now: the worker is not deployed | When the worker is added, run it on the session pooler (port 5432). If its log lines (for example "archived expired jobs") stop, check the port: when the lock is not acquired the worker skips silently |
| CI red on every PR at "checkout" | Job log says "couldn't find remote ref" | The repository is SHA-256: keep `actions/checkout` at v6 or newer |
| Migration failed half-way | `supabase migration list --remote` | Do not edit the migration. Fix it in a new migration; restore the pre-migration backup if data is damaged |

## 6. If a secret leaks

Rotate first, then clean up the place it leaked. Tell the lead.

| Secret | Rotate in | Then update |
| --- | --- | --- |
| Database password | Supabase → Database → Settings → **Reset database password** | `DATABASE_URL` on the API in Render (and the worker's 5432 version when deployed), the owner's secrets file |
| `SUPABASE_SERVICE_ROLE_KEY` / `SUPABASE_ANON_KEY` (legacy keys) | Supabase → Settings → JWT Keys → **Legacy JWT Secret** (rotating it changes both keys; check the Supabase docs for the current steps first) | Render API environment (both keys), Vercel (`NEXT_PUBLIC_SUPABASE_ANON_KEY`), the owner's secrets file; redeploy the web |
| `COOKIE_SECRET` | Generate a new 32+ character value | Render API environment and Vercel, the same value on both; everyone is signed out |
| `RESEND_API_KEY` | Resend → API Keys: create a new key, then delete the old one | `RESEND_API_KEY` in Render |

After rotating, redeploy the affected services and check login, registration and `/ready`.

Supabase is retiring the legacy anon and service_role keys in early 2027. Before then, move the code to the new publishable and secret keys; after that, rotation is per key.

## 7. Open items

- [x] UptimeRobot monitors on the web and the API `/ready`.
- [ ] Lead: verify a domain for Resend (or choose another email provider) so emails reach every user.
- [ ] Lead: decide on Supabase Pro (daily backups, no pause) before real users.
- [ ] Later: deploy the worker when needed (Render Starter $7/month, or a free GitHub Actions schedule), on the session pooler (port 5432).
- [ ] `render.yaml` describes `remotebpo-api` and `remotebpo-worker` on Starter; update it to match the live setup.
- [ ] Suvethica: first real restore test into a second free project.
- [ ] Before early 2027: move off the legacy Supabase keys.
