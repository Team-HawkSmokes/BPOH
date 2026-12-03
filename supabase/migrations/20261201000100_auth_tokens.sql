-- RemoteBPO Hub: Phase 3B auth support (BUILD_SPEC §7 privacy consent, §8 AUTH).
-- Server-only tables: the API (service connection) is the only reader and writer. Browser roles
-- get no privileges and no RLS policies, like login_attempts.

-- Privacy consent given at registration (§7 Privacy, D.5).
alter table public.profiles add column privacy_consented_at timestamptz;

-- One-time tokens for email verification and password reset. Only the SHA-256 hash of the token
-- is stored; the raw token exists only in the emailed link.
create table public.auth_email_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  purpose text not null check (purpose in ('verify_email', 'reset_password')),
  token_hash text not null unique check (char_length(token_hash) = 64),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index auth_email_tokens_user_purpose_idx on public.auth_email_tokens (user_id, purpose, created_at desc);

-- MFA recovery codes (hashed). Each code works once.
create table public.mfa_recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  code_hash text not null unique check (char_length(code_hash) = 64),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index mfa_recovery_codes_user_idx on public.mfa_recovery_codes (user_id);

create trigger set_updated_at before update on public.auth_email_tokens
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.mfa_recovery_codes
  for each row execute function public.set_updated_at();

alter table public.auth_email_tokens enable row level security;
alter table public.mfa_recovery_codes enable row level security;

-- No policies: RLS denies every browser role; revoke the default grants as well.
revoke all on public.auth_email_tokens, public.mfa_recovery_codes from anon, authenticated;

-- The login lockout reads failures per email hash and per IP in a 15-minute window.
create index login_attempts_failures_idx on public.login_attempts (created_at desc) where not success;
