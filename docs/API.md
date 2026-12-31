# API

REST API for RemoteBPO Hub (Express 5, `apps/api`). Base path: `/api/v1`. JSON in, JSON out.

The OpenAPI 3.1 document is generated from the route definitions and is always current:

- Swagger UI: `GET /api/v1/docs`
- OpenAPI JSON: `GET /api/v1/openapi.json`

This file covers the conventions every endpoint shares. Endpoints are added part by part, starting in Phase 3.

## Errors

Every error, including validation, auth, rate-limit, CORS and 404 errors, has the same shape:

```json
{ "error": { "code": "validation_error", "message": "Invalid request", "fields": { "email": ["Invalid email address"] } } }
```

- `code` is stable and machine-readable. Clients switch on it, never on `message`. The full list is `apiErrorCodes` in `packages/shared/src/auth.ts`.
- `message` is safe to show to users. It never contains internal details.
- `fields` appears only on `validation_error`. Body fields use their path (`email`, `languages.0.code`). Query and path parameters are prefixed (`query.page`, `params.id`).

| Status | Codes |
|---|---|
| 400 | `validation_error`, `invalid_json`, `invalid_link` (emailed token unknown, used or expired), `invalid_mfa_code` |
| 401 | `unauthenticated` (no token), `invalid_token` (bad, expired, revoked session or unknown user), `invalid_credentials` (login) |
| 403 | `forbidden` (role), `account_suspended`, `account_inactive` (pending deletion), `email_not_verified`, `mfa_required`, `csrf_invalid`, `cors_forbidden` |
| 404 | `not_found` |
| 409 | `conflict` and domain conflicts (e.g. invalid status transitions) |
| 413 | `payload_too_large` (bodies are limited to 100 kB) |
| 429 | `rate_limited` (with `Retry-After`), `too_many_attempts` (login lockout, with `Retry-After`) |
| 500 | `internal_error` |
| 503 | `service_unavailable` (the auth key server is unreachable) |

Every response carries `x-request-id`. A well-formed incoming `x-request-id` (8-64 characters, letters, digits and dashes) is reused; otherwise the API generates one. Quote it when reporting a problem.

## Authentication

Supabase Auth issues the access tokens (short-lived ES256 JWTs). The API accepts the token from:

1. `Authorization: Bearer <access token>` (Next.js route handlers, server-to-server), or
2. the httpOnly `rb_access` cookie, set by the web app's route handlers.

If an `Authorization` header is present, it is the only credential considered.

The API checks the signature against the Supabase JWKS, plus the issuer, audience (`authenticated`), expiry and `session_id`. It then loads the caller's `role`, `status`, email verification, MFA enrolment and whether the session still exists from the database on every request, in one query. Role claims inside the token are ignored. A session ended by logout, logout-all or a password reset stops working at once, before its access token expires.

Route guards (`apps/api/src/auth/middleware.ts`):

| Guard | Rejects with |
|---|---|
| `requireAuth` | 401 `unauthenticated` / `invalid_token` |
| `requireActive` | 403 `account_suspended` / `account_inactive` |
| `requireVerifiedEmail` | 403 `email_not_verified` |
| `requireMfa` | 403 `mfa_required` (the user has a verified TOTP factor but this session is still `aal1`) |
| `requireRole(...roles)` | 403 `forbidden` |
| `protect(...roles)` | requireAuth + requireActive + requireMfa (+ requireRole when roles are given); the default for protected routes |

## Auth endpoints (`/api/v1/auth`)

Accounts live in Supabase Auth. The API is the only way in: public GoTrue signup is disabled, so consent, the password policy, lockout and rate limits always apply.

| Endpoint | Auth | Success | Notes |
|---|---|---|---|
| `POST /register` | none | 202 | `{ role: candidate\|employer, email, password, fullName, privacyConsent: true }`. Emails a confirmation link (24 h). Same response when the email already has an account; that owner gets an "account exists" email instead. |
| `POST /verify-email` | none | 200 | `{ token }` from the link. One use. |
| `POST /verify-email/resend` | none | 202 | `{ email }`. Always the same response; at most one email per minute per account; the previous link stops working. |
| `POST /login` | none | 200 | `{ email, password }` → `{ status: "ok" \| "mfa_required", session, user }`. Unverified email: 403 `email_not_verified` (only after a correct password). |
| `POST /refresh` | none | 200 | `{ refreshToken? }`, else the `rb_refresh` cookie. Rotating: the old refresh token stops working. |
| `POST /logout` | session | 204 | Ends this session. |
| `POST /logout-all` | session | 204 | Ends every session of the user ("log out all devices"). |
| `GET /me` | session (aal1 allowed) | 200 | User, role, `mfa: { enrolled, level }` and `homePath` for the role-based redirect. |
| `POST /forgot-password` | none | 202 | `{ email }`. Always the same response. Emails a reset link: one use, 60 minutes. |
| `POST /reset-password` | none | 200 | `{ token, password }`. Ends every existing session. A rejected password does not use up the token. |
| `POST /mfa/setup` | employer/admin | 200 | `{ factorId, secret, uri, qrCode }` for an authenticator app. 409 if already set up. |
| `POST /mfa/verify` | session (aal1 allowed) | 200 | `{ code, factorId? }` finishes enrolment (returns 10 `recoveryCodes`, shown once) or the sign-in step (aal2 session). `{ recoveryCode }` removes the authenticator (audited); the current session continues (`session: null`). |

**Sessions.** Session-bearing responses (`login`, `refresh`, `mfa/verify`) return `session: { accessToken, refreshToken, expiresAt }` with `Cache-Control: no-store`. The Next.js route handlers store them in the httpOnly `rb_access` / `rb_refresh` cookies (spec §3); browsers never keep tokens in JavaScript.

**Passwords.** 10-72 characters with an uppercase letter, a lowercase letter, a number and a symbol (`passwordSchema` / `passwordChecks` in `@remotebpo/shared`, the same rules Supabase Auth enforces).

**Lockout and enumeration.** Every login attempt is stored in `login_attempts` (email as an HMAC, plus the IP). After 5 failures for an email (since its last success) or from an IP within 15 minutes, login answers 429 `too_many_attempts` with `Retry-After` until 15 minutes after the 5th failure. Supabase Auth is not called while locked. Failed attempts wait 250 ms, 500 ms, 1 s, 2 s, then 4 s before the response. Unknown emails and wrong passwords get the same 401 body and the same delay and lock treatment. `register`, `forgot-password` and `verify-email/resend` answer identically for known and unknown addresses, no sooner than 600 ms after the request, and send email in the background.

**Emails.** Sent by the API (`EMAIL_PROVIDER=smtp|resend|none`). Locally they arrive in Mailpit (http://127.0.0.1:54324). Links point to `WEB_URL` (`/verify-email?token=…`, `/reset-password?token=…`). With `REQUIRE_EMAIL_VERIFICATION=false` (test/demo only) no confirmation link is needed: the address is confirmed at the first sign-in with the correct password.

## CSRF

Mutations (`POST`, `PUT`, `PATCH`, `DELETE`) authenticated by cookie must send a CSRF token:

1. `GET /api/v1/csrf` returns `{ "csrfToken": "…" }` and sets the readable `rb_csrf` cookie. Calling it again returns the same token while it is valid.
2. Send the token back in the `x-csrf-token` header. It must equal the cookie and carry the server's signature.

Requests that use a Bearer header, or that carry no session cookie, are not cookie-authenticated and skip the check. A failed check returns 403 `csrf_invalid`.

## Rate limits

| Scope | Limit | Key |
|---|---|---|
| Everything under `/api/v1/auth` except the session routes below | 10 per minute | IP |
| `GET /auth/me`, `POST /auth/logout`, `POST /auth/logout-all` | 120 per minute | IP |
| Apply | 20 per hour | user |
| Messaging | 60 per minute | user |
| Reports | 10 per hour | user |
| Uploads | 20 per hour | user |

Responses include the IETF `RateLimit` and `RateLimit-Policy` headers. A request over the limit gets 429 `rate_limited` and a `Retry-After` header. The API trusts one proxy hop for the client IP. The web server forwards the visitor's address only when `TRUST_PROXY_HEADERS=true`; otherwise all browser traffic counts as the web server's address.

## System endpoints

- `GET /health`: 200 `{ "status": "ok" }` while the process is up.
- `GET /ready`: 200 `{ "status": "ready" }` once the database answers, otherwise 503 `{ "status": "unavailable" }`.

## Product endpoint groups

Beyond auth, the API serves the feature routers from Phase 4-10. All follow the same error/CSRF/rate-limit conventions above and are documented in the generated OpenAPI document.

| Group | Endpoints | Notes |
|---|---|---|
| Public | `GET /public/jobs`, `GET /public/jobs/:slug`, `GET /public/companies`, `GET /public/companies/:slug`, `GET /public/stats`, `GET /public/sitemap`, `GET /public/logo?path=` | FTS + facets + sorts, SSR job/company pages, sitemap/robots source |
| Candidate | `GET/PUT /candidate/profile`, resume upload/verify/sign-url, `PUT /candidate/workspace`, `PUT /candidate/availability`, `GET /candidate/typing/*`, saved jobs/saves, dashboard, applications, withdraw | Server-computed completeness, best-typing snapshot |
| Employer | `GET/POST /employer/company`, logo, verification, job CRUD + publish/pause/close/reopen, `GET /employer/jobs`, applicants, `PATCH status`, notes, `GET /employer/applicants/:id/resume`, dashboard | Company must be verified to publish; moderation flags fee phrases |
| Applications | `POST /jobs/:id/apply`, applications list/detail, withdraw | Eligibility + snapshot + duplicate checks |
| Messaging/notifications | `GET /conversations`, `POST /conversations/:id/messages`, `POST /conversations/:id/read`, `GET /notifications`, preferences | Realtime via Supabase Realtime |
| Reviews/reports | `GET/POST /reviews`, reports create/list | Hired/interview/offer eligibility |
| Admin | `GET /admin/kpis`, verifications, decide, jobs, moderate, reviews, moderate, reports, resolve, users, suspend, audit-log | Audit trail for every sensitive action |
| Privacy | `POST /privacy/export`, `POST /privacy/delete`, cancel, list, consent | Signed export URL, 30-day grace |

The full, current list lives in the OpenAPI document (`GET /api/v1/openapi.json`) and is generated from the route schemas themselves, so it cannot drift.

