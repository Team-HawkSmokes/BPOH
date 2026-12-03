-- RemoteBPO Hub: tables (BUILD_SPEC §6). Every table has id, created_at, updated_at.

-- Accounts ------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'candidate',
  full_name text not null default '' check (char_length(full_name) <= 120),
  avatar_path text,
  status public.account_status not null default 'active',
  email_verified_at timestamptz,
  last_login_at timestamptz,
  failed_login_count integer not null default 0 check (failed_login_count >= 0),
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.candidate_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  headline text check (char_length(headline) <= 160),
  location_country text check (char_length(location_country) <= 2),
  location_city text check (char_length(location_city) <= 120),
  timezone text check (char_length(timezone) <= 64),
  phone text check (char_length(phone) <= 32),
  languages jsonb not null default '[]'::jsonb check (jsonb_typeof(languages) = 'array'),
  skills text[] not null default '{}',
  tools text[] not null default '{}',
  process_experience jsonb not null default '[]'::jsonb check (jsonb_typeof(process_experience) = 'array'),
  education jsonb not null default '[]'::jsonb check (jsonb_typeof(education) = 'array'),
  resume_path text,
  workspace jsonb not null default '{}'::jsonb check (jsonb_typeof(workspace) = 'object'),
  availability jsonb not null default '{}'::jsonb check (jsonb_typeof(availability) = 'object'),
  preferred_shift text check (char_length(preferred_shift) <= 60),
  salary_expectation_min integer check (salary_expectation_min >= 0),
  completeness integer not null default 0 check (completeness between 0 and 100),
  best_typing_wpm integer check (best_typing_wpm between 0 and 200),
  best_typing_accuracy numeric(5, 2) check (best_typing_accuracy between 0 and 100),
  open_to_work boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Typing test ---------------------------------------------------------------

create table public.typing_texts (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 100 and 3000),
  difficulty text not null default 'medium' check (difficulty in ('easy', 'medium', 'hard')),
  language text not null default 'en' check (char_length(language) between 2 and 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.typing_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  text_id uuid not null references public.typing_texts (id) on delete restrict,
  nonce text not null unique,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  wpm integer check (wpm between 0 and 200),
  accuracy numeric(5, 2) check (accuracy between 0 and 100),
  valid boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (submitted_at is null or submitted_at >= started_at)
);

-- Companies -----------------------------------------------------------------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  logo_path text,
  description text check (char_length(description) <= 5000),
  website text check (char_length(website) <= 300),
  industries text[] not null default '{}',
  size text check (char_length(size) <= 40),
  hq_country text check (char_length(hq_country) <= 2),
  verification_status public.verification_status not null default 'unverified',
  verified_at timestamptz,
  rating_avg numeric(3, 2) not null default 0 check (rating_avg between 0 and 5),
  rating_count integer not null default 0 check (rating_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  member_role public.member_role not null default 'recruiter',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id)
);

create table public.company_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invited_by uuid references public.profiles (id) on delete set null,
  email text not null check (position('@' in email) > 1),
  member_role public.member_role not null default 'recruiter' check (member_role <> 'owner'),
  token_hash text not null unique,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.company_verifications (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  documents jsonb not null default '[]'::jsonb check (jsonb_typeof(documents) = 'array'),
  submitted_at timestamptz not null default now(),
  status public.verification_status not null default 'pending',
  reviewer_id uuid references public.profiles (id) on delete set null,
  decision_reason text check (char_length(decision_reason) <= 2000),
  risk_signals jsonb not null default '[]'::jsonb check (jsonb_typeof(risk_signals) = 'array'),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Jobs ----------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 3 and 140),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  process_type public.process_type not null,
  work_mode public.work_mode not null,
  required_languages jsonb not null default '[]'::jsonb check (jsonb_typeof(required_languages) = 'array'),
  tools text[] not null default '{}',
  min_typing_wpm integer check (min_typing_wpm between 0 and 200),
  experience_level public.experience_level not null default 'entry',
  shift_start time,
  shift_end time,
  shift_label text check (char_length(shift_label) <= 60),
  timezone text check (char_length(timezone) <= 64),
  schedule_type text check (char_length(schedule_type) <= 60),
  salary_min integer check (salary_min >= 0),
  salary_max integer check (salary_max >= 0),
  currency char(3) not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  pay_period text not null default 'month' check (pay_period = 'month'),
  workspace_requirements jsonb not null default '{}'::jsonb check (jsonb_typeof(workspace_requirements) = 'object'),
  description text check (char_length(description) <= 10000),
  responsibilities text[] not null default '{}',
  requirements text[] not null default '{}',
  benefits text[] not null default '{}',
  screening_questions jsonb not null default '[]'::jsonb check (jsonb_typeof(screening_questions) = 'array'),
  status public.job_status not null default 'draft',
  published_at timestamptz,
  expires_at timestamptz,
  closed_at timestamptz,
  takedown_reason text check (char_length(takedown_reason) <= 2000),
  search tsvector,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint jobs_salary_range check (salary_min is null or salary_max is null or salary_min <= salary_max)
);

create table public.saved_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  job_id uuid not null references public.jobs (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, job_id)
);

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  filters jsonb not null default '{}'::jsonb check (jsonb_typeof(filters) = 'object'),
  alert_frequency public.alert_frequency not null default 'daily',
  last_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Applications --------------------------------------------------------------

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs (id) on delete cascade,
  candidate_id uuid not null references public.profiles (id) on delete cascade,
  status public.application_status not null default 'applied',
  profile_snapshot jsonb not null default '{}'::jsonb,
  resume_snapshot_path text,
  typing_snapshot jsonb,
  answers jsonb not null default '[]'::jsonb check (jsonb_typeof(answers) = 'array'),
  compatibility_score integer check (compatibility_score between 0 and 100),
  applied_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint applications_job_candidate_key unique (job_id, candidate_id)
);

create table public.application_status_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  from_status public.application_status,
  to_status public.application_status not null,
  changed_by uuid, -- actor id; no FK so the append-only history never needs an UPDATE
  note text check (char_length(note) <= 2000),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create table public.employer_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.applications (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Messaging -----------------------------------------------------------------

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references public.applications (id) on delete cascade,
  candidate_id uuid not null references public.profiles (id) on delete cascade,
  company_id uuid not null references public.companies (id) on delete cascade,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  attachment_path text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Notifications -------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type text not null check (type in (
    'new_application', 'status_change', 'new_message', 'job_alert', 'verification_decision', 'report_resolved'
  )),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notification_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  event_type text not null check (event_type in (
    'new_application', 'status_change', 'new_message', 'job_alert', 'verification_decision', 'report_resolved'
  )),
  in_app boolean not null default true,
  email boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, event_type)
);

-- Trust & safety ------------------------------------------------------------

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  candidate_id uuid not null references public.profiles (id) on delete cascade,
  application_id uuid not null unique references public.applications (id) on delete cascade,
  payment_reliability smallint not null check (payment_reliability between 1 and 5),
  training smallint not null check (training between 1 and 5),
  management smallint not null check (management between 1 and 5),
  comment text check (char_length(comment) <= 2000),
  status public.review_status not null default 'published',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  target_type public.report_target_type not null,
  target_id uuid not null,
  reason text not null check (reason in (
    'scam', 'asks_for_payment', 'fake_company', 'misleading_pay', 'harassment', 'other'
  )),
  details text check (char_length(details) <= 2000),
  status public.report_status not null default 'open',
  resolved_by uuid references public.profiles (id) on delete set null,
  resolution_note text check (char_length(resolution_note) <= 2000),
  sla_due_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid, -- no FK: audit rows are immutable and outlive deleted accounts
  action text not null check (char_length(action) between 1 and 80),
  target_type text check (char_length(target_type) <= 40),
  target_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  ip inet,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.data_request_type not null,
  status public.data_request_status not null default 'pending',
  file_path text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  email_hash text not null,
  ip inet,
  success boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
