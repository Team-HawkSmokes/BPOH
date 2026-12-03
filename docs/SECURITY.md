# Security

Threat model and checklist for RemoteBPO Hub (BUILD_SPEC Phase 11). Reviewed alongside the Phase 12 runbook.

## 1. Scope and assets

- **Users**: candidates (PII: identity, profile snapshot, resume, typing scores, availability, messages, notes) and employers (company data, verification documents, resumes they can view, audit rows).
- **Marketplace integrity**: job listings, verification badges, reviews, reports, notifications, emails, search results.
- **Operations**: API tokens, session cookies, CSRF tokens, storage keys, audit rows, logs.

## 2. Controls implemented

| Area | Control | Evidence |
|---|---|---|
| Auth | Supabase Auth with public signup off; API-created accounts (`email_confirm: false`) so consent/policy/RBAC rules hold; JWT verification with `jose` against Supabase JWKS (ES256/RS256 only), issuer + `aud=authenticated` + expiry + `session_id`; profile reload per request | `apps/api/src/auth/*` |
| Sessions | httpOnly, Secure, SameSite=Lax `rb_access`/`rb_refresh` cookies set by Next.js route handlers; short-lived access tokens; rotating refresh tokens; logout/logout-all/password reset invalidate sessions immediately | `apps/web/app/api/backend/*`, `apps/api/src/auth/mfa.ts` |
| CSRF | Signed double-submit cookie (`rb_csrf`) + `x-csrf-token` echo; Bearer-authenticated and cookie-less mutations skip the check | `apps/api/src/middleware/csrf.ts` |
| Brute force | Lockout after 5 failures per email (HMAC-keyed) / IP within 15 min, progressive delay, 429 `too_many_attempts` + `Retry-After`; unknown emails take the same path | `apps/api/src/routes/auth.ts` |
| MFA | Optional TOTP for employer/admin; `protect()` enforces aal2 after login when enrolled; recovery codes (shown once, stored hashed) remove the factor through the admin API | `apps/api/src/routes/auth.ts` |
| Rate limits | Auth 10/min/IP; apply 20/h; messaging 60/min; reports 10/h; uploads 20/h. IETF `RateLimit` headers returned | `apps/api/src/middleware/rate-limit.ts` |
| API | Express with Helmet (CSP/HSTS/X-Frame-Options/Referrer-Policy/Permissions-Policy/COOP), CORS allow-list from `CORS_ORIGIN`, pino with PII redaction, request ids (`x-request-id`), central generic error handler, OpenAPI at `/api/v1/docs` | `apps/api/src/app.ts`, `docs/API.md` |
| Web | CSP (`default-src 'self'`, no frame sources, frame-ancestors none, object-src none, base-uri self, form-action self), HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, no dangerous `X-DNS-Prefetch`, `/api/backend` no-store | `apps/web/next.config.ts` |
| RBAC | `requireRole`, `requireActive`, `requireVerifiedEmail`, `requireMfa`, `protect` in one chain; role always from `public.profiles.role`; ownership checks per feature (`requireCompany`) | `apps/api/src/auth/middleware.ts` |
| Data isolation | Postgres RLS on every table, policy helper functions, narrowed grants, server-only writes via service role; private storage buckets with ownership-scoped access and signed URLs | `supabase/migrations/*` |
| State integrity | Append-only audit log + status history; service-role writes recorded via `app.actor_id`; status machine trigger (SQLSTATE `P0409` → 409) | `supabase/migrations/*`, `apps/api/src/routes/*` |
| Input | Zod validation on body/query/path, output encoding + server-side sanitization for rich text, SSRF-safe company website validation, uploads allow-listed (MIME + extension + magic bytes) and size-capped (5 MB) with private buckets | `apps/api/src/middleware/validate.ts`, `apps/api/src/storage.ts`, `apps/api/src/routes/*` |
| PII/logging | Sensitive keys redacted at any depth, emails/tokens/JWTs masked, bodies never logged, query values masked in URLs | `apps/api/src/redact.ts`, `apps/api/src/logger.ts` |
| Reports/hardening | 24h report SLA, admin audit trail, suspension blocks sessions immediately, deletion grace and anonymisation | `apps/api/src/routes/admin.ts`, `apps/api/src/routes/privacy.ts` |

## 3. Review checklist before production

1. `pnpm audit --prod` and Trivy on the built images: no high/critical findings.
2. CSP header present on every response and verified with a header check on the deployed origin.
3. RLS matrix documented and covered by pgTAP tests (`supabase/tests/database/002_rls_*`).
4. Rate-limit presets verified for every public endpoint; auth limit at 10/min/IP.
5. No secrets in code, images, logs or browser bundles; service-role key absent from `apps/web`.
6. `GET /api/v1/docs` reachable only on the private API host or with the docs flag disabled outside production (plain-http dev).
7. Audit log immutability verified by `006_audit_append_only`.
8. Error handling audited: no stack traces or internal fields in API responses; generic messages on auth failure.

## 4. Open risks / follow-ups

- The in-memory rate-limit store must move to Postgres before running more than one API replica (recorded in `docs/DECISIONS.md`).
- API-level dependency scanning (Trivy) is wired into CI; run the first production scan before go-live.
- OWASP Top 10 review sign-off (see `docs/RUNBOOK.md` §8) is the responsibility of the release owner.
