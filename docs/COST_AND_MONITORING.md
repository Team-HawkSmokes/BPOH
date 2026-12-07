# Cost summary and monitoring check

Status: draft, 2026-12-07. Prices and limits checked on the providers' official pages on that date; they change, so recheck before a decision.
Owner: Suvethica (DevOps). Related: [RUNBOOK.md](RUNBOOK.md) (§6 monitoring, §7 backups).

## 1. What runs where today

| Part | Service | Plan | Cost now |
| --- | --- | --- | --- |
| Database, Auth, Storage | Supabase (`remotebpo-hub`, Singapore, org Team-HawkSmokes) | Free | $0 |
| Web (Next.js) | Vercel (`bpoh-two.vercel.app`) | Hobby | $0 |
| API + worker | To confirm: Dumidu is deploying it (7 Dec) | To confirm | To confirm |
| Transactional email | To confirm: `EMAIL_PROVIDER` (Resend or SMTP) | To confirm | To confirm |
| Code and CI | GitHub (public repo, Actions) | Free | $0 |
| Uptime checks | Not set up yet (section 4) | | $0 |

**Total today: $0 per month**, plus the API host if it is on a paid plan.

## 2. Free plan limits that matter for this app

| Service | Limit | What happens / risk |
| --- | --- | --- |
| Supabase Free | 500 MB database per project, 1 GB file storage, 5 GB egress, 50,000 monthly active users, 2 active projects | Resumes, logos and verification documents use the 1 GB file storage; this is the first limit we are likely to hit |
| Supabase Free | **No automatic backups** | RUNBOOK §7.1 says Supabase takes daily backups: that is only true on paid plans. Today the database has no backup |
| Supabase Free | **Project pauses after 1 week of inactivity** | The site stops working until someone resumes the project in the dashboard |
| Vercel Hobby | **Non-commercial, personal use only.** Commercial use needs Pro | Fine for an internship demo. A real company launch needs Vercel Pro |
| Render Free (if used for the API) | Spins down after 15 minutes without traffic; the next request waits about 1 minute. 750 free instance hours per workspace per month | Slow first request after idle. Keeping the API awake 24/7 uses about 720 to 744 hours, so a second always-on free service (for example the worker) does not fit |
| Resend Free (if used) | 3,000 emails per month, **100 per day** | Verification, reset and alert emails stop for the day after 100 |

## 3. Cost if the app goes live for real users

| Service | Plan | Price | What it fixes |
| --- | --- | --- | --- |
| Supabase | Pro | from $25/month per organization | Daily backups (7 days), no inactivity pause, 8 GB database disk, 100 GB file storage, 250 GB egress, 100,000 MAU |
| Vercel | Pro | from $20/month | Allowed for commercial use |
| API host | To confirm | To confirm | No spin-down |
| Email | Resend Pro (if used) | $20/month for 50,000 emails | No daily limit |

Minimum for a commercial launch: **Supabase Pro + Vercel Pro = about $45/month**, plus the API host and email if needed.

Recommendation: stay on free plans while the app is a demo or in testing. Move Supabase to Pro first (backups and no pause) before any real user data goes in.

## 4. Monitoring check (live deployment)

The alerting and dashboard work in the old Project-BPO repo (Grafana Alloy + Loki on k3s) does not run in this setup: there is no Kubernetes cluster here. This table compares RUNBOOK §6 "What to alert on" with what exists today.

| RUNBOOK §6 alert | Covered today? | Proposed (free) |
| --- | --- | --- |
| `/ready` failing for 2 minutes | No | UptimeRobot (free: 50 monitors, 5-minute checks, commercial use allowed) keyword monitor on the API `/ready`, plus one on the web home page |
| 5xx rate > 1% for 5 minutes | No | API host logs for now; later a log drain to Grafana Cloud with the Day 12 rules adapted to this API's log fields |
| Login `429` spike / lockouts | No | Same as above |
| Report SLA (`overdueReports`) | Yes, in the admin overview | none needed |
| Worker loop heartbeat | No | UptimeRobot heartbeat is paid; use the worker log line in the host's logs, or a free healthchecks.io check pinged by the worker |
| Email bounces | Depends on provider | Resend dashboard |
| Supabase health | Yes, built in | Weekly look at Supabase Advisors (security and performance) and Usage |

A `/ready` check every 5 minutes also keeps the database active, so Supabase does not pause the project. On a free API host, the same check keeps the API awake and uses instance hours (see section 2).

## 5. Actions

1. Dumidu: confirm the API and worker host, plan, URL and email provider; then fill in the "To confirm" cells in sections 1 and 3.
2. Suvethica: create UptimeRobot monitors for the web home page now and the API `/ready` once the API is live.
3. Lead: decide on Supabase Pro before real data; until then, take a manual `pg_dump` backup before every migration (scripts: Project-BPO `infra/backup/`).
4. RUNBOOK §7.1 is updated in this change: the Free plan has no automatic backups.
5. Before early 2027: move from the legacy anon/service_role keys to the new publishable/secret keys (Supabase is retiring the legacy keys).

Sources: supabase.com/pricing, vercel.com/docs/limits/fair-use-guidelines, vercel.com/pricing, render.com/docs/free, resend.com/pricing, help.uptimerobot.com (free plan use).
