# Cost summary and monitoring check

Status: 2026-12-11 (updated to the live setup: API on Render Free, no worker, Resend email). Prices and limits checked on the providers' official pages on that date; they change, so recheck before a decision.
Owner: Suvethica (DevOps). Related: [RUNBOOK.md](RUNBOOK.md) (§6 monitoring, §7 backups).

## 1. What runs where today

| Part | Service | Plan | Cost now |
| --- | --- | --- | --- |
| Database, Auth, Storage | Supabase (`remotebpo-hub`, Singapore, org Team-HawkSmokes) | Free | $0 |
| Web (Next.js) | Vercel (`bpoh-two.vercel.app`) | Hobby | $0 |
| API (`bpoh-api`, `https://bpoh-api.onrender.com`) | Render (Docker image from `apps/api/Dockerfile`) | Free | $0 |
| Background worker | Not deployed (lead's decision, 2026-12-11: not needed for now) | none | $0 |
| Transactional email | Resend (`EMAIL_PROVIDER=resend`) | Free, test mode (no verified domain) | $0 |
| Code and CI | GitHub (public repo, Actions) | Free | $0 |
| Uptime checks | UptimeRobot ("BPOH web" home page, "BPOH API ready" on `/ready`) | Free | $0 |

**Total today: $0 per month.** Everything is on free plans.

`render.yaml` in the repo still describes two Starter services (`remotebpo-api`, `remotebpo-worker`). The live setup is different: one free web service, `bpoh-api`, and no worker.

## 2. Free plan limits that matter for this app

| Service | Limit | What happens / risk |
| --- | --- | --- |
| Supabase Free | 500 MB database per project, 1 GB file storage, 5 GB egress, 50,000 monthly active users, 2 active projects | Resumes, logos and verification documents use the 1 GB file storage; this is the first limit we are likely to hit |
| Supabase Free | **No automatic backups** | RUNBOOK §7.1 says Supabase takes daily backups: that is only true on paid plans. Today the database has no backup |
| Supabase Free | **Project pauses after 1 week of inactivity** | The site stops working until someone resumes the project in the dashboard |
| Vercel Hobby | **Non-commercial, personal use only.** Commercial use needs Pro | Fine for an internship demo. A real company launch needs Vercel Pro |
| Render Free | Web services spin down after 15 minutes idle; 750 free instance hours per month. Background workers have **no free instance type** (Starter, $7/month, is the lowest) | The UptimeRobot `/ready` check every 5 minutes keeps the API awake, so it uses about 730 of the 750 hours. That is why the worker is not deployed |
| Resend Free | 3,000 emails per month, 100 per day. **Without a verified domain, it only sends to the Resend account owner's own email** | Other users do not get verification or reset emails. Fix: verify a domain in Resend, or switch to another provider (for example Brevo Free, 300 emails per day) |

## 3. Cost if the app goes live for real users

| Service | Plan | Price | What it fixes |
| --- | --- | --- | --- |
| Supabase | Pro | from $25/month per organization | Daily backups (7 days), no inactivity pause, 8 GB database disk, 100 GB file storage, 250 GB egress, 100,000 MAU |
| Vercel | Pro | from $20/month | Allowed for commercial use |
| API | Render Starter | $7/month | Always on, no cold start, no instance-hour limit |
| Worker (when needed) | Render Starter, or a free GitHub Actions schedule | $7/month or $0 | Closes expired jobs, sends job alerts, processes account deletions |
| Email | Resend Free with a verified domain; Pro if more is needed | $0, or $20/month for 50,000 emails | Emails reach every user. Needs a domain the company owns |

Minimum for a commercial launch: **Supabase Pro + Vercel Pro + Render Starter (API) = about $52/month**. Add $7/month if the worker runs on Render, plus a domain.

Recommendation: stay on free plans while the app is a demo or in testing. Move Supabase to Pro first (backups and no pause) before any real user data goes in.

## 4. Monitoring check (live deployment)

The alerting and dashboard work in the old Project-BPO repo (Grafana Alloy + Loki on k3s) does not run in this setup: there is no Kubernetes cluster here. This table compares RUNBOOK §6 "What to alert on" with what exists today.

| RUNBOOK §6 alert | Covered today? | Proposed (free) |
| --- | --- | --- |
| `/ready` failing for 2 minutes | Yes: UptimeRobot "BPOH API ready" (5-minute checks, email alerts) | none needed. UptimeRobot Free allows 50 monitors and commercial use |
| 5xx rate > 1% for 5 minutes | No | API host logs for now; later a log drain to Grafana Cloud with the Day 12 rules adapted to this API's log fields |
| Login `429` spike / lockouts | No | Same as above |
| Report SLA (`overdueReports`) | Yes, in the admin overview | none needed |
| Worker loop heartbeat | Not applicable: no worker deployed | When the worker is added: a free healthchecks.io check pinged by the worker (UptimeRobot heartbeat is paid) |
| Email bounces | No | Resend dashboard (Emails, Logs) |
| Supabase health | Yes, built in | Weekly look at Supabase Advisors (security and performance) and Usage |

A `/ready` check every 5 minutes also keeps the database active, so Supabase does not pause the project. On Render Free, the same check keeps the API awake and uses instance hours (see section 2).

## 5. Actions

1. Done: UptimeRobot monitors on the web home page and the API `/ready` (5-minute checks, email alerts).
2. Lead: decide on a verified domain for Resend (or another email provider) before real users, so verification and reset emails reach everyone.
3. Lead: decide on Supabase Pro before real data; until then, take a manual `pg_dump` backup before every migration ([PRODUCTION_OPERATIONS.md](PRODUCTION_OPERATIONS.md) §3).
4. When the worker is needed: run it on the Supabase **session pooler (port 5432)**, because it uses `pg_try_advisory_lock`, which does not hold reliably through the transaction pooler (6543).
5. RUNBOOK §7.1 is updated in this change: the Free plan has no automatic backups.
6. Before early 2027: move from the legacy anon/service_role keys to the new publishable/secret keys (Supabase is retiring the legacy keys).

Sources: supabase.com/pricing, vercel.com/docs/limits/fair-use-guidelines, vercel.com/pricing, render.com/docs/free, resend.com/pricing, help.uptimerobot.com (free plan use).
