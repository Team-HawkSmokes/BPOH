# supabase/

Supabase CLI project for the **local** stack (Postgres, Auth, Storage, Realtime in Docker).
Never `link`, `login` or `db push` from here; hosted environments are provisioned in Phase 12.

| Path | Contents |
|---|---|
| `config.toml` | Local stack config (ports 54321-54325, 5 MB uploads, password policy, email confirmation on, public signup off, TOTP MFA, Mailpit SMTP on 54325) |
| `migrations/` | Ordered schema: enums, tables, indexes, functions/triggers, RLS, storage |
| `seed.sql` | Idempotent development data (BUILD_SPEC §14), applied by `supabase db reset`. Aborts unless the database is the local CLI stack |
| `guard-local.mjs` | Run first by `pnpm db:reset`: refuses when the project is linked or the stack is not local |
| `seed-files.mjs` | Uploads the PDFs that seeded resume/verification paths point to |
| `tests/database/` | pgTAP suite (`pnpm db:test`): RLS, state machine, triggers, search plan, storage |

Commands (from the repo root): `pnpm db:start`, `pnpm db:reset`, `pnpm db:test`, `pnpm db:types`, `pnpm db:stop`.
