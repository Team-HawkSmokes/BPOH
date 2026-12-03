-- RemoteBPO Hub: functions and triggers (BUILD_SPEC §6 triggers, §7 business rules).
-- Every function pins search_path to '' and schema-qualifies its references.

-- updated_at ----------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  for t in
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and c.relname not in ('audit_log', 'application_status_history')
  loop
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end;
$$;

-- Role and membership helpers (used by RLS policies) ------------------------
-- security definer so policies can consult other tables without recursive RLS evaluation.

create function public.auth_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid();
$$;

create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin' and p.status = 'active'
  );
$$;

create function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.status = 'active');
$$;

create function public.is_company_member(
  p_company_id uuid,
  p_roles public.member_role[] default array['owner', 'recruiter', 'viewer']::public.member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.company_members m
    join public.profiles p on p.id = m.user_id
    where m.company_id = p_company_id
      and m.user_id = auth.uid()
      and m.member_role = any (p_roles)
      and p.status = 'active'
  );
$$;

create function public.is_job_member(
  p_job_id uuid,
  p_roles public.member_role[] default array['owner', 'recruiter', 'viewer']::public.member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.jobs j
    where j.id = p_job_id and public.is_company_member(j.company_id, p_roles)
  );
$$;

-- The candidate who applied, or a member of the hiring company.
create function public.is_application_party(p_application_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.applications a
    where a.id = p_application_id
      and (a.candidate_id = auth.uid() or public.is_job_member(a.job_id))
  );
$$;

create function public.is_conversation_party(p_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id = p_conversation_id
      and (c.candidate_id = auth.uid() or public.is_company_member(c.company_id))
  );
$$;

-- True when the given candidate applied to any job of a company the current user belongs to.
create function public.is_applicant_of_my_company(p_candidate_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.candidate_id = p_candidate_id and public.is_company_member(j.company_id)
  );
$$;

-- True when the current user is in a conversation with the given user (either side).
create function public.shares_conversation_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    where (c.candidate_id = auth.uid() and exists (
            select 1 from public.company_members m where m.company_id = c.company_id and m.user_id = p_user_id))
       or (c.candidate_id = p_user_id and public.is_company_member(c.company_id))
  );
$$;

create function public.has_applied_to_job(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.applications a where a.job_id = p_job_id and a.candidate_id = auth.uid());
$$;

-- Auth signup -> profile ------------------------------------------------------
-- Role comes only from the signup metadata and is limited to candidate/employer.
-- Admins are promoted by an operator; signup can never create one.

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := case
    when new.raw_user_meta_data ->> 'role' = 'employer' then 'employer'::public.user_role
    else 'candidate'::public.user_role
  end;
begin
  insert into public.profiles (id, role, full_name, email_verified_at)
  values (
    new.id,
    v_role,
    left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 120),
    new.email_confirmed_at
  )
  on conflict (id) do nothing;

  if v_role = 'candidate' then
    insert into public.candidate_profiles (user_id) values (new.id) on conflict (user_id) do nothing;
  end if;

  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.sync_email_verified()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email_verified_at = new.email_confirmed_at where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_confirmed
  after update of email_confirmed_at on auth.users
  for each row
  when (old.email_confirmed_at is distinct from new.email_confirmed_at)
  execute function public.sync_email_verified();

-- Companies -------------------------------------------------------------------

create function public.add_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.company_members (company_id, user_id, member_role)
  values (new.id, new.owner_id, 'owner')
  on conflict (company_id, user_id) do update set member_role = 'owner';
  return new;
end;
$$;

create trigger companies_add_owner_membership
  after insert on public.companies
  for each row execute function public.add_owner_membership();

-- Jobs: search vector ---------------------------------------------------------
-- Weights: A title, B company name + tools, C description, D responsibilities + requirements.

create function public.jobs_search_vector()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_company text;
begin
  select c.name into v_company from public.companies c where c.id = new.company_id;
  new.search :=
    setweight(to_tsvector('english'::regconfig, coalesce(new.title, '')), 'A')
    || setweight(to_tsvector('english'::regconfig,
         coalesce(v_company, '') || ' ' || array_to_string(new.tools, ' ')), 'B')
    || setweight(to_tsvector('english'::regconfig, coalesce(new.description, '')), 'C')
    || setweight(to_tsvector('english'::regconfig,
         array_to_string(new.responsibilities, ' ') || ' ' || array_to_string(new.requirements, ' ')), 'D');
  return new;
end;
$$;

create trigger jobs_search_vector
  before insert or update on public.jobs
  for each row execute function public.jobs_search_vector();

-- Renaming a company refreshes its jobs' search vectors.
create function public.companies_refresh_job_search()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.jobs set search = null where company_id = new.id;
  return new;
end;
$$;

create trigger companies_refresh_job_search
  after update of name on public.companies
  for each row
  when (old.name is distinct from new.name)
  execute function public.companies_refresh_job_search();

-- Jobs: lifecycle (§7 FR-061/063) ---------------------------------------------
-- Publishing requires a verified company; expires_at defaults to 30 days after publishing.

create function public.jobs_lifecycle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status is distinct from 'published') then
    if not exists (
      select 1 from public.companies c where c.id = new.company_id and c.verification_status = 'verified'
    ) then
      raise exception using
        errcode = '42501',
        message = 'company_not_verified: publishing requires a verified company';
    end if;
    new.published_at := coalesce(new.published_at, now());
    new.expires_at := coalesce(new.expires_at, new.published_at + interval '30 days');
  end if;

  if new.status = 'closed' and (tg_op = 'INSERT' or old.status is distinct from 'closed') then
    new.closed_at := coalesce(new.closed_at, now());
  end if;

  return new;
end;
$$;

create trigger jobs_lifecycle
  before insert or update of status on public.jobs
  for each row execute function public.jobs_lifecycle();

-- Applications ----------------------------------------------------------------

-- FR-104: one application per job per candidate (friendly error before the UNIQUE constraint),
-- employers/admins cannot apply, and new applications always start as 'applied'.
create function public.applications_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A signed-in user may only apply as themselves. Checked first so the duplicate check below
  -- can never reveal another candidate's applications.
  if auth.uid() is not null and new.candidate_id is distinct from auth.uid() then
    raise exception using
      errcode = '42501',
      message = 'new row violates row-level security policy for table "applications"';
  end if;

  if exists (
    select 1 from public.applications a where a.job_id = new.job_id and a.candidate_id = new.candidate_id
  ) then
    raise exception using
      errcode = '23505',
      message = 'already_applied: You already applied to this job',
      constraint = 'applications_job_candidate_key';
  end if;

  if not exists (select 1 from public.profiles p where p.id = new.candidate_id and p.role = 'candidate') then
    raise exception using errcode = '42501', message = 'not_a_candidate: only candidates can apply';
  end if;

  new.status := 'applied';
  new.applied_at := coalesce(new.applied_at, now());
  new.withdrawn_at := null;
  return new;
end;
$$;

create trigger applications_before_insert
  before insert on public.applications
  for each row execute function public.applications_before_insert();

-- FR-101 state machine:
--   applied -> under_review -> assessment -> interview -> offer -> hired
--   rejected from any non-terminal state (employer only)
--   withdrawn from any non-terminal state (candidate only)
--   hired, rejected, withdrawn are terminal.
-- Invalid transitions raise SQLSTATE P0409 (mapped to HTTP 409 by the API).
-- Actor rules apply when a user JWT is present; service-role calls (auth.uid() is null)
-- come from the API, which enforces the same rules and records the actor via app.actor_id.
create function public.validate_application_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_allowed boolean;
begin
  if new.status = old.status then
    return new;
  end if;

  v_allowed := old.status not in ('hired', 'rejected', 'withdrawn') and (
    new.status in ('rejected', 'withdrawn')
    or (old.status = 'applied' and new.status = 'under_review')
    or (old.status = 'under_review' and new.status = 'assessment')
    or (old.status = 'assessment' and new.status = 'interview')
    or (old.status = 'interview' and new.status = 'offer')
    or (old.status = 'offer' and new.status = 'hired')
  );

  if not v_allowed then
    raise exception using
      errcode = 'P0409',
      message = format('invalid_status_transition: %s -> %s', old.status, new.status);
  end if;

  if v_uid is not null then
    if new.status = 'withdrawn' then
      if v_uid <> old.candidate_id then
        raise exception using errcode = '42501', message = 'forbidden: only the candidate can withdraw';
      end if;
    elsif not public.is_job_member(old.job_id, array['owner', 'recruiter']::public.member_role[]) then
      raise exception using errcode = '42501', message = 'forbidden: only the employer can change this status';
    end if;
  end if;

  if new.status = 'withdrawn' then
    new.withdrawn_at := now();
  end if;

  return new;
end;
$$;

create trigger applications_validate_status
  before update of status on public.applications
  for each row execute function public.validate_application_status();

-- Append-only status history. The actor is the JWT user, or app.actor_id set by the API
-- for service-role calls; app.status_note optionally carries a note.
create function public.log_application_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return new;
  end if;

  insert into public.application_status_history (application_id, from_status, to_status, changed_by, note)
  values (
    new.id,
    case when tg_op = 'UPDATE' then old.status end,
    new.status,
    coalesce(nullif(current_setting('app.actor_id', true), '')::uuid, auth.uid()),
    nullif(current_setting('app.status_note', true), '')
  );
  return new;
end;
$$;

create trigger applications_log_status
  after insert or update of status on public.applications
  for each row execute function public.log_application_status();

-- Every application gets exactly one conversation between the candidate and the company.
create function public.create_conversation_for_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.conversations (application_id, candidate_id, company_id)
  select new.id, new.candidate_id, j.company_id
  from public.jobs j
  where j.id = new.job_id
  on conflict (application_id) do nothing;
  return new;
end;
$$;

create trigger applications_create_conversation
  after insert on public.applications
  for each row execute function public.create_conversation_for_application();

-- Append-only guard ------------------------------------------------------------
-- Blocks UPDATE/DELETE/TRUNCATE for every role, including service_role and postgres.
-- History rows may only disappear through an ON DELETE CASCADE from their application
-- (account deletion), detected by the nested trigger depth.

create function public.prevent_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and tg_table_name = 'application_status_history' and pg_trigger_depth() > 1 then
    return old;
  end if;
  raise exception using
    errcode = '42501',
    message = format('append_only: %s rows cannot be changed or deleted', tg_table_name);
end;
$$;

create trigger audit_log_append_only
  before update or delete on public.audit_log
  for each row execute function public.prevent_mutation();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.prevent_mutation();
create trigger application_status_history_append_only
  before update or delete on public.application_status_history
  for each row execute function public.prevent_mutation();
create trigger application_status_history_no_truncate
  before truncate on public.application_status_history
  for each statement execute function public.prevent_mutation();

-- Messaging ------------------------------------------------------------------

create function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;

create trigger messages_touch_conversation
  after insert on public.messages
  for each row execute function public.touch_conversation();

-- Reviews -> company rating ---------------------------------------------------
-- rating_avg = mean over published reviews of (payment_reliability + training + management) / 3.

create function public.refresh_company_rating(p_company_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.companies c
  set rating_avg = coalesce(s.avg, 0), rating_count = s.cnt
  from (
    select
      round(avg((r.payment_reliability + r.training + r.management) / 3.0), 2) as avg,
      count(*)::integer as cnt
    from public.reviews r
    where r.company_id = p_company_id and r.status = 'published'
  ) s
  where c.id = p_company_id;
$$;

create function public.reviews_refresh_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.refresh_company_rating(new.company_id);
  end if;
  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and old.company_id <> new.company_id) then
    perform public.refresh_company_rating(old.company_id);
  end if;
  return null;
end;
$$;

create trigger reviews_refresh_rating
  after insert or update or delete on public.reviews
  for each row execute function public.reviews_refresh_rating();

-- Candidate completeness -------------------------------------------------------
-- Ten sections worth 10 points each (onboarding steps from §8 plus the typing test).

create function public.compute_candidate_completeness()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.completeness :=
      (case when coalesce(btrim(new.headline), '') <> '' then 10 else 0 end)
    + (case when new.location_country is not null and new.timezone is not null then 10 else 0 end)
    + (case when jsonb_array_length(new.languages) > 0 then 10 else 0 end)
    + (case when cardinality(new.skills) + cardinality(new.tools) > 0 then 10 else 0 end)
    + (case when jsonb_array_length(new.process_experience) > 0 then 10 else 0 end)
    + (case when jsonb_array_length(new.education) > 0 then 10 else 0 end)
    + (case when new.resume_path is not null then 10 else 0 end)
    + (case when new.workspace <> '{}'::jsonb then 10 else 0 end)
    + (case when exists (
         select 1 from jsonb_each(new.availability) d
         where jsonb_typeof(d.value) = 'array' and jsonb_array_length(d.value) > 0
       ) then 10 else 0 end)
    + (case when new.best_typing_wpm is not null then 10 else 0 end);
  return new;
end;
$$;

create trigger candidate_profiles_completeness
  before insert or update on public.candidate_profiles
  for each row execute function public.compute_candidate_completeness();

-- Reports: 24h SLA ------------------------------------------------------------

create function public.reports_set_sla()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.sla_due_at := new.created_at + interval '24 hours';
  return new;
end;
$$;

create trigger reports_set_sla
  before insert on public.reports
  for each row execute function public.reports_set_sla();
