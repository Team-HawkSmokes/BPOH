# Cost summary and monitoring check

Status: 2026-12-08 (API on Render added). Prices and limits checked on the providers' official pages on that date; they change, so recheck before a decision.
Owner: Suvethica (DevOps). Related: [RUNBOOK.md](RUNBOOK.md) (§6 monitoring, §7 backups).

## 1. What runs where today

| Part | Service | Plan | Cost now |
| --- | --- | --- | --- |
| Database, Auth, Storage | Supabase (`remotebpo-hub`, Singapore, org Team-HawkSmokes) | Free | $0 |
| Web (Next.js) | Vercel (`bpoh-two.vercel.app`) | Hobby | $0 |
| API (`remotebpo-api`) + worker (`remotebpo-worker`) | Render, Singapore, from `render.yaml` (same Docker image) | Starter + Starter | $7 + $7 = $14 |
| Transactional email | SMTP (`EMAIL_PROVIDER=smtp` in `render.yaml`, for example a Gmail app password) | Free mailbox | $0 |
| Code and CI | GitHub (public repo, Actions) | Free | $0 |
| Uptime checks | UptimeRobot (web home page; API `/ready` once live) | Free | $0 |

**Total today: about $14 per month** (the two Render Starter services). Everything else is on free plans.

## 2. Free plan limits that matter for this app

| Service | Limit | What happens / risk |
| --- | --- | --- |
| Supabase Free | 500 MB database per project, 1 GB file storage, 5 GB egress, 50,000 monthly active users, 2 active projects | Resumes, logos and verification documents use the 1 GB file storage; this is the first limit we are likely to hit |
| Supabase Free | **No automatic backups** | RUNBOOK §7.1 says Supabase takes daily backups: that is only true on paid plans. Today the database has no backup |
| Supabase Free | **Project pauses after 1 week of inactivity** | The site stops working until someone resumes the project in the dashboard |
| Vercel Hobby | **Non-commercial, personal use only.** Commercial use needs Pro | Fine for an internship demo. A real company launch needs Vercel Pro |
| Render | Background workers have **no free instance type** (Starter is the lowest). Free web services spin down after 15 minutes idle | This is why both services are on Starter: Starter stays always on, so there is no cold start |
| SMTP with a personal mailbox | The mail provider's daily sending limit and anti-spam rules apply | Fine for testing. For real users use a transactional provider with its own domain (Resend Free: 3,000 emails per month, 100 per day) |

## 3. Cost if the app goes live for real users

| Service | Plan | Price | What it fixes |
| --- | --- | --- | --- |
| Supabase | Pro | from $25/month per organization | Daily backups (7 days), no inactivity pause, 8 GB database disk, 100 GB file storage, 250 GB egress, 100,000 MAU |
| Vercel | Pro | from $20/month | Allowed for commercial use |
| API + worker | Render Starter (already) | $14/month | Already always on. Move to Standard ($25 each) only if 512 MB RAM is not enough |
| Email | Resend Pro (if needed) | $20/month for 50,000 emails | Own sending domain, no daily limit |

Minimum for a commercial launch: **Supabase Pro + Vercel Pro + Render Starter x2 = about $59/month**, plus email if needed.

Recommendation: stay on free plans while the app is a demo or in testing. Move Supabase to Pro first (backups and no pause) before any real user data goes in.

## 4. Monitoring check (live deployment)

The alerting and dashboard work in the old Project-BPO repo (Grafana Alloy + Loki on k3s) does not run in this setup: there is no Kubernetes cluster here. This table compares RUNBOOK §6 "What to alert on" with what exists today.

| RUNBOOK §6 alert | Covered today? | Proposed (free) |
| --- | --- | --- |
| `/ready` failing for 2 minutes | Partly: Render health check on `/ready` | UptimeRobot (free: 50 monitors, 5-minute checks, commercial use allowed) keyword monitor on the API `/ready`, plus one on the web home page |
| 5xx rate > 1% for 5 minutes | No | API host logs for now; later a log drain to Grafana Cloud with the Day 12 rules adapted to this API's log fields |
| Login `429` spike / lockouts | No | Same as above |
| Report SLA (`overdueReports`) | Yes, in the admin overview | none needed |
| Worker loop heartbeat | No | UptimeRobot heartbeat is paid; use the worker log line in the host's logs, or a free healthchecks.io check pinged by the worker |
| Email bounces | No | Mailbox bounce messages for now; a transactional provider's dashboard later |
| Supabase health | Yes, built in | Weekly look at Supabase Advisors (security and performance) and Usage |

A `/ready` check every 5 minutes also keeps the database active, so Supabase does not pause the project. On a free API host, the same check keeps the API awake and uses instance hours (see section 2).

## 5. Actions

1. Dumidu: set `DATABASE_URL` on the **worker** service to the Supabase **session pooler (port 5432)**. `render.yaml` gives the worker the same port 6543 URL as the API, but the worker uses `pg_try_advisory_lock`, which does not hold reliably through the transaction pooler.
2. Suvethica: UptimeRobot monitor on the web home page is set up (5-minute checks, email alerts); add the API `/ready` once the API URL is live. Render also uses `/ready` as its health check (`render.yaml`).
3. Lead: decide on Supabase Pro before real data; until then, take a manual `pg_dump` backup before every migration (scripts: Project-BPO `infra/backup/`).
4. RUNBOOK §7.1 is updated in this change: the Free plan has no automatic backups.
5. Before early 2027: move from the legacy anon/service_role keys to the new publishable/secret keys (Supabase is retiring the legacy keys).

Sources: supabase.com/pricing, vercel.com/docs/limits/fair-use-guidelines, vercel.com/pricing, render.com/docs/free, resend.com/pricing, help.uptimerobot.com (free plan use).
