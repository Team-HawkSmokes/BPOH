# REMOTEBPO HUB — COMPLETE BUILD SPECIFICATION (single source of truth)

## 0. HOW YOU MUST WORK
You are a senior full-stack engineer building a production-quality MVP end to end. Work phase by phase (Section 15). After each phase: run the app, run tests, fix errors, commit with a Conventional Commit message, and write a 5-line status report. Never leave TODOs, mock data in production paths, dead buttons or placeholder text. Every screen must work against the real backend. If something is ambiguous, choose the simplest option consistent with this spec, record it in /docs/DECISIONS.md, and continue. Never commit secrets; only .env.example files.

## 1. PRODUCT
RemoteBPO Hub is a niche, trust-first job marketplace exclusively for REMOTE Business Process Outsourcing (BPO) roles (voice, non-voice, tech support, data entry, content moderation, healthcare/finance BPO). Users: Guest (browse), Candidate (apply), Employer/Recruiter (post jobs, manage applicants), Admin (verify, moderate). Goals: help candidates find safe, well-matched remote BPO jobs fast; help employers hire qualified, verified-fit people; keep scams out. Free for candidates; no payments/billing in MVP.
Out of scope: native apps, advanced AI matching, video interviews, payroll, background-check vendors, white-label, billing.

## 2. SOURCES OF TRUTH
- Visual design: /design-reference (Figma Make export: React 19 + Vite + Tailwind v4 + lucide-react; src/App.tsx, src/index.css). Match markup, spacing, copy, icons and behavior of its 8 views: Home, Jobs listing, Job detail (+3-step Apply modal, sticky mobile apply bar), Candidate dashboard, Employer dashboard, Applicants pipeline (kanban), Admin verification queue, UI kit.
- Screens not in the export must be designed in the same language using the same components (list in Section 9).
- Requirements: this document (derived from the SRS/FRS, FR-001...FR-180).

## 3. STACK AND ARCHITECTURE (fixed)
- Monorepo (pnpm workspaces): /apps/web, /apps/api, /packages/shared (Zod schemas, types, constants, compatibility + typing scoring functions), /supabase (migrations, seed, config), /design-reference, /docs, /.github/workflows, docker-compose.yml.
- Web: Next.js 15 App Router + TypeScript + React 19, Tailwind CSS v4 + CSS variables from the design, React Hook Form + Zod, TanStack Query, lucide-react. SSR/SSG for public pages. Deploy: Vercel.
- API: Node.js + Express + TypeScript under /api/v1, Zod validation, Helmet, CORS allow-list, express-rate-limit, pino logging, centralized error handler, OpenAPI doc at /api/v1/docs. Multi-stage Dockerfile, non-root user, /health and /ready endpoints. Deploy: container on Render/Railway/Fly.io. NOTE: Supabase cannot host Express; it provides the services below.
- Supabase: PostgreSQL (migrations in /supabase/migrations, RLS on EVERY table), Auth, Storage (private buckets), Realtime (messages, notifications).
- Auth: Supabase Auth underneath (email+password, email verification, reset, optional Google/LinkedIn OAuth, TOTP MFA for employer/admin). Login/register/refresh go through the Express API so it can enforce lockout and rate limits; sessions are stored in httpOnly, Secure, SameSite=Lax cookies set by Next.js route handlers; short-lived access token with rotating refresh. Role is read ONLY from profiles.role in the database, never from client input.
- Background jobs: pg-boss (Postgres-backed queue) run as a worker process in the API container: job-alert emails, notification emails, job expiry/auto-archive (daily), stale-draft cleanup, data export generation.
- Email: Resend (or SMTP) with HTML templates: verify email, reset password, new application, status change, new message, job alert digest, verification decision.
- Realtime: Supabase Realtime (no Socket.io). Redis/BullMQ are NOT used.
- CI/CD: GitHub Actions: lint, typecheck, unit tests, API integration tests, build images, Trivy scan, npm audit, deploy web to Vercel, API to the container host, run migrations via Supabase CLI. Staging first, then production by manual approval.

## 4. DESIGN SYSTEM (from the export; implement as CSS variables + Tailwind theme)
Colors: lime #A3E635 (hover #8FD51F) | deep ink #122327 | action ink #152925 | muted #5A6E66 | green text #527B12 (alt #5C870F) | pale sage #E4EEE3 | cool sage #9BB0B5 | soft surface #F1F5F2 | canvas #F3F7F4 | line #D9E3DC | danger #B94343 | surface #FFFFFF | secondary dark #344B46 | funnel shades: ink, #344B46, #5A6E66, #7CA32E, lime.
Font: Inter only (Regular + Bold); headings letter-spacing -0.025em; hero H1 50px (34px mobile).
Shape and layout: cards 12px radius, inputs/buttons 8-10px, hero panel 30px; header 72px (64px mobile); content max-width 1200px, 24px gutters (16px mobile); workspace layout = 240px fixed side nav + main; mobile = bottom tab bar (candidate: Home, Jobs, Applications, Messages, Profile; employer: Home, Jobs, Applicants, Messages, Company); subtle "arowana scale" background texture on body/workspace/how-it-works; focus ring 3px lime at 55% opacity.
Rules: lime is ONLY a background/accent, never text on white (use #527B12 for green text). Primary button = lime bg + ink text. Active top-nav item = ink bg + lime text. Admin side nav = ink bg. Badges = pale sage + ink text. Status chips must differ by label + icon, not color alone.
Components to build once and reuse: Logo, Header, TrustStrip, Footer, Button (primary/secondary/ghost/destructive/disabled), Badge (verified/remote/process/mode), Field (with error state), Select, Checkbox, Toggle, Tabs, JobCard (company logo + Verified badge, title, process + mode + Remote badges, language, shift/timezone, salary, tool chips, profile-match meter, posted time, response-time hint, save heart, View job), CompanyCard, FilterPanel (desktop sidebar + mobile overlay with "Show N jobs"), Pagination, Modal (focus trap, Esc, aria-modal), Stepper/progress line, MetricCard, ProgressRing, Kanban column/card, DataTable, Alert (info/warn/error), Toast, EmptyState, ErrorState, Skeleton, Avatar, FileUpload, WeeklyAvailabilityGrid, StatusChip, RatingStars, SideNav, WorkspaceHeader, MobileTabs.
Accessibility: WCAG 2.1 AA, 44px touch targets, aria-labels on icon buttons, aria-pressed on save, aria-current on nav, labels on all inputs, keyboard navigation, reduced-motion support, axe checks on core flows. Responsive at 375 / 768 / 1440; no horizontal page scroll.

## 5. ROLES AND RBAC (FR-005)
- Guest: browse jobs/companies; prompts to register when applying/posting.
- Candidate: profile, apply, save, alerts, messages, reviews, withdraw.
- Employer: company, jobs, applicants, notes, messages, team invites.
- Admin: verification, moderation, reports, users, audit log, KPIs.
Enforce at three layers: Next.js middleware (route guards), Express middleware (JWT + role + resource ownership), Postgres RLS. Employers cannot apply; candidates cannot post; suspended accounts are blocked everywhere.

## 6. DATABASE (design full schema, indexes, constraints, triggers, RLS)
Enums: user_role(candidate, employer, admin); account_status(active, suspended, pending_deletion); process_type(voice, non_voice, tech_support, data_entry, content_moderation, healthcare_bpo, finance_bpo, customer_service, other); work_mode(voice, non_voice, blended); job_status(draft, published, paused, closed, archived); application_status(applied, under_review, assessment, interview, offer, hired, rejected, withdrawn); verification_status(unverified, pending, verified, rejected); report_status(open, in_review, resolved, dismissed); proficiency (CEFR A1..C2, native).
Tables (all with id uuid, created_at, updated_at; use snake_case):
- profiles(id = auth.users.id, role, full_name, avatar_path, status, email_verified_at, last_login_at, failed_login_count, locked_until)
- candidate_profiles(user_id, headline, location_country, location_city, timezone (IANA), phone, languages jsonb [{code, proficiency}], skills text[], tools text[], process_experience jsonb [{process_type, years}], education jsonb, resume_path, workspace jsonb {quiet_space, internet_mbps, headset, webcam, power_backup_hours}, availability jsonb (weekly windows per day, in candidate timezone), preferred_shift text, salary_expectation_min, completeness int, best_typing_wpm, best_typing_accuracy, open_to_work bool)
- typing_texts(id, text, difficulty, language), typing_attempts(id, user_id, text_id, nonce, started_at, submitted_at, wpm, accuracy, valid bool)
- companies(owner_id, name, slug unique, logo_path, description, website, industries text[], size, hq_country, verification_status, verified_at, rating_avg, rating_count)
- company_members(company_id, user_id, member_role[owner, recruiter, viewer]), company_invites(email, token_hash, expires_at, accepted_at)
- company_verifications(company_id, documents jsonb [{path, type}], submitted_at, status, reviewer_id, decision_reason, risk_signals jsonb, reviewed_at)
- jobs(company_id, created_by, title, slug unique, process_type, work_mode, required_languages jsonb [{code, min_proficiency}], tools text[], min_typing_wpm, experience_level[entry, 1_2_years, 3_plus], shift_start, shift_end, shift_label, timezone, schedule_type, salary_min, salary_max, currency, pay_period=month, workspace_requirements jsonb {quiet_space, min_mbps, headset, webcam, power_backup_hours}, description, responsibilities text[], requirements text[], benefits text[], screening_questions jsonb, status, published_at, expires_at (deadline), closed_at, takedown_reason, search tsvector)
- saved_jobs(user_id, job_id unique pair)
- saved_searches(user_id, name, filters jsonb, alert_frequency[instant, daily, weekly, off], last_sent_at)
- applications(job_id, candidate_id, status, profile_snapshot jsonb, resume_snapshot_path, typing_snapshot jsonb, answers jsonb, compatibility_score, applied_at, withdrawn_at, UNIQUE(job_id, candidate_id))
- application_status_history(application_id, from_status, to_status, changed_by, note, created_at) — append-only
- employer_notes(application_id, author_id, body) — visible to employer team only, never to candidates
- conversations(application_id unique, candidate_id, company_id, last_message_at), messages(conversation_id, sender_id, body, attachment_path, read_at)
- notifications(user_id, type, payload jsonb, read_at), notification_preferences(user_id, event_type, in_app bool, email bool)
- reviews(company_id, candidate_id, application_id unique, payment_reliability 1-5, training 1-5, management 1-5, comment, status[published, hidden, removed])
- reports(reporter_id, target_type[job, company, user, review, message], target_id, reason, details, status, resolved_by, resolution_note, sla_due_at = created_at + 24h)
- audit_log(actor_id, action, target_type, target_id, metadata jsonb, ip, created_at) — append-only; RLS forbids UPDATE/DELETE for every role
- data_requests(user_id, type[export, delete], status, file_path, requested_at, completed_at)
- login_attempts(email_hash, ip, success, created_at)
Triggers/functions: create profile on auth signup; application_status_history on status change; validate status transitions; update companies.rating_avg/count on review change; recompute candidate completeness; maintain jobs.search tsvector (title, description, tools, company name); prevent duplicate applications; auto-create conversation on application insert.
Indexes: GIN on jobs.search, tools, required_languages; btree on (status, published_at), (process_type), (company_id), (salary_min, salary_max), applications(job_id, status), notifications(user_id, read_at), messages(conversation_id, created_at).
RLS (write policies for each table): candidates read/write only their own rows; employers only their company's jobs/applications/notes; published jobs and verified company pages are public read; notes never readable by candidates; messages only by the two parties; audit_log insert via service role only; storage policies per bucket.
Storage buckets (private): resumes, avatars_logos, verification_docs, message_attachments, exports. Allow-list PDF/DOC/DOCX (resumes, docs), PNG/JPG/WebP (logos), max 5 MB; validate MIME and extension server-side; random file names; signed URLs with 5-15 min expiry; service-role key NEVER reaches the browser.

## 7. BUSINESS RULES (must be implemented exactly)
Application state machine (FR-101): applied -> under_review -> assessment -> interview -> offer -> hired. rejected allowed from any non-terminal state by the employer. withdrawn allowed from any non-terminal state by the candidate only. Terminal: hired, rejected, withdrawn. Invalid transitions return 409. Every change writes status_history and notifies the other party. Both parties see history; only employer sees notes (FR-102). Candidate can withdraw with confirmation (FR-103). One application per job per candidate (FR-104; DB constraint + friendly UI message "You already applied").
Apply eligibility: logged in as candidate, email verified, job published and not past deadline, company verified, account active. Apply snapshots the profile, resume path, and best typing result at that moment (FR-100).
Job lifecycle (FR-061/063): draft -> published -> paused/closed; publishing requires a verified company and all required fields; expires_at defaults to 30 days after publish; a daily job archives expired jobs and sets status archived; paused/closed/archived jobs disappear from search but remain visible to applicants who already applied.
Company verification (FR-041): employer uploads registration docs + business email/domain -> status pending -> admin approves (Verified badge shown everywhere) or rejects with reason (employer can resubmit). Compute risk_signals automatically: free-email domain, website domain mismatch, duplicate company name/domain, prior reports, newly created account. Approval/rejection writes audit_log with reviewer, timestamp, evidence.
Compatibility score 0-100 (FR-082), computed server-side by one shared function: language 40% (all required languages met at >= required CEFR level; partial credit per language) + skills/tools 35% (overlap ratio with job tools and listed requirements) + timezone/shift overlap 25% (overlap hours between candidate availability and job shift divided by shift length). Return the breakdown ("matches 8 of 9 requirements") for the Job detail match panel. Shown only to logged-in candidates and to employers on applicants. Recommended jobs = top scores among published jobs the candidate has not applied to.
Typing test (FR-120): 2-minute test. Server issues a random passage + one-time nonce + start timestamp; client disables paste/drag-drop; on submit the server recomputes WPM = (correct characters / 5) / minutes and accuracy = correct / typed characters, rejects results with impossible timing or WPM > 200, stores every attempt, updates best_typing_wpm/accuracy, allows retake (keep best). Dashboard "Best next action" card launches it when the candidate has no score.
Reviews (FR-161): only by a candidate whose application reached interview, offer or hired; one per application; 3 ratings + comment; published immediately, admin can hide/remove; company rating_avg recomputed.
Messaging (FR-140): conversation exists only for an existing application; only the candidate and the company's members can read/write; block when account suspended; rate-limited; attachments allow-listed; report-user action.
Notifications (FR-141/142): events = new application, status change, new message, job alert, verification decision, report resolved. Each has per-user in_app/email toggles (default on). Realtime bell with unread count.
Saved searches and alerts (FR-083/024): save current filters with frequency; worker emails matching new jobs; unsubscribe link works without login.
Reports (FR-162): "Report this job/company/user/review" everywhere; reasons: scam, asks for payment/fees, fake company, misleading pay, harassment, other; admin reviews with a 24h SLA indicator ("Reports reviewed within 24h" claim must be true or removed); actions: take down content, suspend account, dismiss; all audited.
Trust promises shown in the UI must be enforced: no application or equipment fees (flag job text containing fee/payment keywords for moderation), verified employers only, one-tap reporting.
Privacy (D.5): privacy notice + consent at registration; self-service "Export my data" (JSON/zip via worker, signed URL) and "Delete my account" (30-day grace, then anonymize/delete files); no selling of data; data minimization.
Hero statistics ("live remote roles", "verified employers", "candidate trust score") are computed from the database and cached 5 minutes; never hard-coded. "Usually responds in N days" = median employer first-response time, hidden if fewer than 5 samples.

## 8. FEATURES BY MODULE
AUTH (FR-001..007): register as Candidate or Employer (role cards); password min 10 chars + upper/lower/number/symbol with live strength meter; email verification required before apply/post; login with generic error messages; lockout/progressive delay after 5 failed attempts per email/IP (login_attempts, 15 min); forgot/reset with one-time token expiring in 60 min; optional Google/LinkedIn OAuth; optional TOTP MFA for employer/admin (setup, enter code, recovery codes); logout all devices; role-based redirects after login.
CANDIDATE (FR-020..025): onboarding wizard with autosave: basics + location + timezone; languages + proficiency; skills, tools (Zendesk, Salesforce, Jira, Intercom, Slack, etc.), process experience; education + resume upload; remote workspace checklist (quiet space, internet Mbps with optional speed input, headset, webcam, power backup hours); preferred shifts via weekly availability grid; typing test step. Profile page with inline edit and completeness ring; saved jobs; alerts; dashboard (best next action, profile strength, application activity/status counts, next interview, recommended jobs); my applications with status timeline and withdraw.
EMPLOYER (FR-040..043): company profile (name, logo, description, website, industries); verification flow; multi-step job form with draft autosave: Basics (title, process type, work mode), Requirements (languages + level, tools, min typing WPM, experience, workspace requirements), Schedule (shift, timezone, schedule type), Compensation (min/max monthly, currency), Description (about, responsibilities, requirements, benefits, screening questions), Review + Publish; job table with status toggles; dashboard (high-intent candidates card = applicants >= 90% match, hiring funnel from status history over 30 days, needs-attention list = unreviewed > 48h, expiring jobs, unanswered messages); applicants pipeline kanban (desktop) / status tabs (mobile) with filters, match %, typing score; applicant detail with resume viewer (signed URL), typing score, workspace checklist, status change, history, private notes, message; invite teammates by email (Should).
SEARCH (FR-080..083): Postgres full-text keyword + faceted filters (process type, work mode, language, shift/timezone, experience, tools, monthly salary min/max); sort by relevance, newest, salary, timezone match; filters stored in URL query params; result count; pagination; empty state; save search + alert banner ("Create an alert for ...").
JOB DETAIL (FR-062): SSR with JobPosting JSON-LD, Open Graph, canonical URL; facts grid (salary, shift, experience, language, typing speed, deadline); about, responsibilities, remote workspace requirements checklist, tools; match panel; Apply with profile (3-step modal: Profile, Questions, Review; success screen with tracking link); Save; Share; Report; company summary; sticky mobile apply bar.
COMPANY PAGE (FR-160): SSR; Verified badge, description, open jobs, rating summary and reviews, report button.
MESSAGING + NOTIFICATIONS (FR-140..142): see Section 7.
ADMIN (FR-180): overview KPIs (pending review, approved this week, flagged, users, active jobs, applications); verification queue table (Company, Submitted, Documents, Risk signals, Reviewer, Action) with document viewer and approve/reject-with-reason; moderation of jobs and reviews with take-down; users list with suspend/unsuspend; reports inbox with SLA; audit log filterable by actor/action/date; "Trust and safety checkpoint" note showing approvals are recorded in the audit log.
ACCOUNT: change password, MFA, notification preferences, export data, delete account.

## 9. ROUTES / SCREENS
Public: / , /jobs , /jobs/[slug] , /companies , /companies/[slug] , /safety , /about , /privacy , /terms , /for-employers.
Auth: /register , /login , /verify-email , /forgot-password , /reset-password , /mfa.
Candidate (/candidate): dashboard, onboarding, profile, typing-test, saved, alerts, applications, applications/[id], messages, notifications, settings.
Employer (/employer): dashboard, company, company/verification, jobs, jobs/new, jobs/[id]/edit, jobs/[id]/applicants (kanban), applicants/[id], team, messages, notifications, settings.
Admin (/admin): overview, verifications, jobs, reviews, reports, users, audit-log.
System: 403, 404, 500, offline banner, session-expired modal.
Screens present in the design export must match it; all others use the same components and tokens. Each list screen implements loading (skeleton), empty, and error states from the UI kit.

## 10. API (REST, /api/v1, JSON, Zod-validated, paginated lists, consistent error shape {error:{code,message,fields}})
auth: POST register, login, logout, refresh, verify-email/resend, forgot-password, reset-password, mfa/setup, mfa/verify; GET me.
candidate: GET/PUT profile; POST resume upload-url; PUT availability, workspace; GET dashboard; GET recommended-jobs; typing: POST typing/start, POST typing/submit, GET typing/history.
jobs (public): GET /jobs (search + filters + sort + pagination), GET /jobs/:slug, GET /jobs/:id/similar; saved: GET/POST/DELETE /saved-jobs; saved-searches CRUD.
employer: GET/PUT company, POST logo upload-url, POST verification, GET verification status; jobs CRUD + POST /jobs/:id/publish|pause|close|reopen; GET /employer/dashboard; GET /jobs/:id/applicants; GET /applications/:id; PATCH /applications/:id/status; notes CRUD; team invites.
applications: POST /jobs/:id/apply, GET /me/applications, POST /applications/:id/withdraw.
messaging: GET conversations, GET/POST messages, POST mark-read.
notifications: GET, POST mark-read, GET/PUT preferences.
reviews: POST /companies/:id/reviews, GET company reviews.
reports: POST /reports.
admin: GET kpis; verifications list/decide; jobs/reviews moderate; users list/suspend; reports list/resolve; GET audit-log.
privacy: POST /me/export, POST /me/delete, GET /me/requests.
public stats: GET /stats (cached).
Rate limits: auth 10/min/IP, apply 20/hour/user, messaging 60/min/user, reports 10/hour/user, uploads 20/hour/user.

## 11. SECURITY (mandatory)
Argon2id/bcrypt cost >= 12 (handled by Supabase Auth); httpOnly Secure cookies; CSRF protection for cookie-authenticated mutations; RBAC + ownership check on every route; RLS everywhere; Zod on all inputs; output encoding and sanitization of rich text (DOMPurify server-side); Helmet with CSP, HSTS, X-Frame-Options, Referrer-Policy; CORS locked to web origin; rate limiting; upload allow-list, size limit, magic-byte check, private buckets, signed URLs; no secrets in code/images/logs; PII redaction in logs; audit log for verify, take-down, suspend, role change, data export/delete; dependency scanning (npm audit, Trivy) in CI; non-root minimal containers; secrets injected at runtime; encrypted backups; WAF/bot protection note in runbook; generic auth errors; SSRF-safe handling of company website URLs.

## 12. NON-FUNCTIONAL
Search and key pages p95 < 1.5 s; simple APIs p95 < 300 ms; image optimization via next/image; code splitting; ISR/caching for public job and company pages; Lighthouse >= 90 (performance, accessibility, SEO) on home, job detail, company page; sitemap.xml, robots.txt, canonical tags; structured logging with request IDs; /health and /ready; basic metrics.

## 13. DEVOPS AND CONFIG
docker-compose.yml: web + api + worker + local Postgres/Supabase CLI stack. .env.example for web and api listing every variable: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY (server only), DATABASE_URL, API_URL, WEB_URL, CORS_ORIGIN, COOKIE_SECRET, RESEND_API_KEY, EMAIL_FROM, SENTRY_DSN (optional), OAUTH client ids (optional), NODE_ENV. Provide: README (running locally in under 10 minutes), /docs/RUNBOOK.md (deploy, rollback, backups/restore test, incident steps, monitoring), /docs/ARCHITECTURE.md, /docs/API.md, /docs/DECISIONS.md, /docs/DESIGN-DIFF.md (any deviation from the design export and why). Git workflow: feature branches, Conventional Commits, PR template, branch protection notes; never push to main directly.

## 14. TESTING AND SEED DATA
Unit: compatibility score, typing WPM/accuracy, status transitions, slug generation, salary/shift parsing. API integration (real test DB): auth + lockout, RBAC and ownership (candidate cannot post, employer cannot apply, cross-company access denied), duplicate-apply block, upload validation, RLS checks, notification fan-out. Playwright E2E: register candidate -> verify -> onboarding -> typing test -> search -> apply -> employer reviews and changes status -> candidate sees update and messages; employer registers -> verification -> admin approves -> publish job; admin takes down a reported job. Accessibility checks (axe) on core pages at 375 and 1440.
Seed (idempotent script): 1 admin (admin@remotebpo.test), 3 employers (2 verified, 1 pending) with companies, ~40 realistic remote BPO jobs across all process types and timezones (including the three in the design: Cloudstaff Pro Customer Support Specialist, NexaCare Solutions Healthcare Claims Associate, Vertex Global Technical Support Advisor), 12 candidates, applications in every status with history, reviews, conversations, notifications, reports, typing texts. Document all test credentials in the README.

## 15. PHASES (stop after each; run, test, fix, commit, report)
1 Monorepo scaffold, shared package, design tokens, UI component library, layouts (public header/footer, workspace side nav, mobile tabs, admin), /ui-kit page matching the export.
2 Database: migrations, enums, triggers, RLS, storage buckets, seed.
3 API foundation + Auth: register, login with lockout, email verification, reset, cookies/sessions, RBAC middleware, MFA, role redirects.
4 Candidate: profile, onboarding wizard, resume upload, workspace, availability, completeness.
5 Employer: company, verification upload, job form and lifecycle, expiry worker.
6 Public: home (real stats), search + filters + saved searches, job detail (SSR + JSON-LD), company page, sitemap.
7 Applications: apply modal flow, snapshots, my applications, employer kanban, applicant detail, status machine, notes, history, compatibility scoring.
8 Typing test.
9 Messaging, notifications, preferences, emails, job-alert worker.
10 Reviews, reports, admin console (KPIs, verification queue with risk signals, moderation, reports SLA, users, audit log).
11 Privacy export/delete, security hardening pass, accessibility pass, performance pass, error pages, offline banner.
12 Dockerfiles, docker-compose, CI/CD, staging deploy to Supabase + Vercel + API host, runbook, full E2E run, final DESIGN-DIFF.

## 16. DEFINITION OF DONE
All Must requirements FR-001..FR-180 pass; every design-export view matches side by side at 375/768/1440 and is wired to real data; all missing screens exist in the same visual language; no console errors; no hard-coded business data; RLS verified by tests; Lighthouse >= 90 on public pages; CI green; the app deploys from a clean clone using the README; DESIGN-DIFF.md and DECISIONS.md complete.
