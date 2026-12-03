-- RemoteBPO Hub: row level security (BUILD_SPEC §5, §6).
-- Model:
--   * RLS is enabled on every public table; anything not granted by a policy is denied.
--   * Table privileges are narrowed first: anon may only SELECT the three public tables,
--     authenticated may SELECT (filtered by RLS) and write only the columns granted below.
--     Server-owned columns (roles, verification, scores, snapshots) are written by the API
--     with the service-role key, which bypasses RLS and never reaches the browser.

-- Extra policy helpers --------------------------------------------------------

create function public.is_company_verified(p_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.companies c where c.id = p_company_id and c.verification_status = 'verified'
  );
$$;

-- §7 apply eligibility: candidate role, active account, verified email,
-- job published and not past its deadline, company verified.
create function public.can_apply(p_job_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'candidate' and p.status = 'active' and p.email_verified_at is not null
  ) and exists (
    select 1
    from public.jobs j
    join public.companies c on c.id = j.company_id
    where j.id = p_job_id
      and j.status = 'published'
      and (j.expires_at is null or j.expires_at > now())
      and c.verification_status = 'verified'
  );
$$;

-- §7 FR-161: a candidate may review only through their own application to that company,
-- and only once it has reached interview, offer or hired.
create function public.can_review(p_application_id uuid, p_company_id uuid)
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
    where a.id = p_application_id
      and a.candidate_id = auth.uid()
      and j.company_id = p_company_id
      and exists (
        select 1 from public.application_status_history h
        where h.application_id = a.id and h.to_status in ('interview', 'offer', 'hired')
      )
  ) and public.is_active_user();
$$;

create function public.is_application_employer(
  p_application_id uuid,
  p_roles public.member_role[] default array['owner', 'recruiter', 'viewer']::public.member_role[]
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.applications a
    where a.id = p_application_id and public.is_job_member(a.job_id, p_roles)
  );
$$;

-- Internal helper: only triggers and the service role may call it.
revoke execute on function public.refresh_company_rating(uuid) from public, anon, authenticated;

-- Privileges ------------------------------------------------------------------

revoke all on all tables in schema public from anon;
revoke insert, update, delete, truncate on all tables in schema public from authenticated;

grant select on public.jobs, public.companies, public.reviews to anon;

-- Server-only tables: nothing for browser roles.
revoke all on public.login_attempts from authenticated;

-- Append-only tables: no role can change or delete rows (a trigger also enforces this).
revoke update, delete, truncate on public.audit_log, public.application_status_history from service_role;

-- Column-level write grants for authenticated users (RLS still decides which rows).
grant update (full_name, avatar_path) on public.profiles to authenticated;

grant update (
  headline, location_country, location_city, timezone, phone, languages, skills, tools,
  process_experience, education, resume_path, workspace, availability, preferred_shift,
  salary_expectation_min, open_to_work
) on public.candidate_profiles to authenticated;

grant insert (owner_id, name, slug, logo_path, description, website, industries, size, hq_country)
  on public.companies to authenticated;
grant update (name, slug, logo_path, description, website, industries, size, hq_country)
  on public.companies to authenticated;

grant insert (company_id, user_id, member_role), update (member_role), delete
  on public.company_members to authenticated;

grant insert (company_id, invited_by, email, member_role, token_hash, expires_at), delete
  on public.company_invites to authenticated;

grant insert (company_id, documents) on public.company_verifications to authenticated;

grant insert (
  company_id, created_by, title, slug, process_type, work_mode, required_languages, tools, min_typing_wpm,
  experience_level, shift_start, shift_end, shift_label, timezone, schedule_type, salary_min, salary_max,
  currency, workspace_requirements, description, responsibilities, requirements, benefits,
  screening_questions, status, expires_at
) on public.jobs to authenticated;
grant update (
  title, slug, process_type, work_mode, required_languages, tools, min_typing_wpm, experience_level,
  shift_start, shift_end, shift_label, timezone, schedule_type, salary_min, salary_max, currency,
  workspace_requirements, description, responsibilities, requirements, benefits, screening_questions,
  status, expires_at
) on public.jobs to authenticated;
grant delete on public.jobs to authenticated;

grant insert (user_id, job_id), delete on public.saved_jobs to authenticated;
grant insert (user_id, name, filters, alert_frequency), update (name, filters, alert_frequency), delete
  on public.saved_searches to authenticated;

grant insert (job_id, candidate_id, answers), update (status) on public.applications to authenticated;

grant insert (application_id, author_id, body), update (body), delete on public.employer_notes to authenticated;

grant insert (conversation_id, sender_id, body, attachment_path), update (read_at)
  on public.messages to authenticated;

grant update (read_at) on public.notifications to authenticated;
grant insert (user_id, event_type, in_app, email), update (in_app, email)
  on public.notification_preferences to authenticated;

grant insert (company_id, candidate_id, application_id, payment_reliability, training, management, comment),
  update (status)
  on public.reviews to authenticated;

grant insert (reporter_id, target_type, target_id, reason, details),
  update (status, resolved_by, resolution_note)
  on public.reports to authenticated;

grant insert (user_id, type) on public.data_requests to authenticated;

-- Enable RLS everywhere ---------------------------------------------------------

do $$
declare
  t text;
begin
  for t in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end;
$$;

-- profiles --------------------------------------------------------------------

create policy profiles_select_own on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy profiles_select_admin on public.profiles
  for select to authenticated using ((select public.is_admin()));
create policy profiles_select_employer_applicants on public.profiles
  for select to authenticated using (public.is_applicant_of_my_company(id));
create policy profiles_select_conversation_party on public.profiles
  for select to authenticated using (public.shares_conversation_with(id));
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- candidate_profiles ----------------------------------------------------------

create policy candidate_profiles_select_own on public.candidate_profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy candidate_profiles_select_admin on public.candidate_profiles
  for select to authenticated using ((select public.is_admin()));
create policy candidate_profiles_select_employer_applicants on public.candidate_profiles
  for select to authenticated using (public.is_applicant_of_my_company(user_id));
create policy candidate_profiles_update_own on public.candidate_profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- typing ----------------------------------------------------------------------

create policy typing_texts_select_authenticated on public.typing_texts
  for select to authenticated using (true);
create policy typing_attempts_select_own on public.typing_attempts
  for select to authenticated using (user_id = (select auth.uid()));
create policy typing_attempts_select_admin on public.typing_attempts
  for select to authenticated using ((select public.is_admin()));

-- companies -------------------------------------------------------------------

create policy companies_select_verified on public.companies
  for select to anon, authenticated using (verification_status = 'verified');
create policy companies_select_member on public.companies
  for select to authenticated using (public.is_company_member(id));
create policy companies_select_admin on public.companies
  for select to authenticated using ((select public.is_admin()));
create policy companies_insert_employer on public.companies
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and (select public.auth_role()) = 'employer'
    and (select public.is_active_user())
  );
create policy companies_update_owner on public.companies
  for update to authenticated
  using (public.is_company_member(id, array['owner']::public.member_role[]))
  with check (public.is_company_member(id, array['owner']::public.member_role[]));

-- company_members ---------------------------------------------------------------

create policy company_members_select_team on public.company_members
  for select to authenticated using (user_id = (select auth.uid()) or public.is_company_member(company_id));
create policy company_members_select_admin on public.company_members
  for select to authenticated using ((select public.is_admin()));
create policy company_members_insert_owner on public.company_members
  for insert to authenticated
  with check (public.is_company_member(company_id, array['owner']::public.member_role[]) and member_role <> 'owner');
create policy company_members_update_owner on public.company_members
  for update to authenticated
  using (public.is_company_member(company_id, array['owner']::public.member_role[]) and member_role <> 'owner')
  with check (public.is_company_member(company_id, array['owner']::public.member_role[]) and member_role <> 'owner');
create policy company_members_delete_owner on public.company_members
  for delete to authenticated
  using (public.is_company_member(company_id, array['owner']::public.member_role[]) and member_role <> 'owner');

-- company_invites -------------------------------------------------------------

create policy company_invites_select_team on public.company_invites
  for select to authenticated
  using (public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[]));
create policy company_invites_insert_team on public.company_invites
  for insert to authenticated
  with check (
    invited_by = (select auth.uid())
    and public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[])
  );
create policy company_invites_delete_team on public.company_invites
  for delete to authenticated
  using (public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[]));

-- company_verifications ---------------------------------------------------------

create policy company_verifications_select_owner on public.company_verifications
  for select to authenticated using (public.is_company_member(company_id, array['owner']::public.member_role[]));
create policy company_verifications_select_admin on public.company_verifications
  for select to authenticated using ((select public.is_admin()));
create policy company_verifications_insert_owner on public.company_verifications
  for insert to authenticated
  with check (public.is_company_member(company_id, array['owner']::public.member_role[]));

-- jobs ------------------------------------------------------------------------

create policy jobs_select_public on public.jobs
  for select to anon, authenticated
  using (
    status = 'published'
    and (expires_at is null or expires_at > now())
    and public.is_company_verified(company_id)
  );
create policy jobs_select_member on public.jobs
  for select to authenticated using (public.is_company_member(company_id));
create policy jobs_select_applicant on public.jobs
  for select to authenticated using (public.has_applied_to_job(id));
create policy jobs_select_admin on public.jobs
  for select to authenticated using ((select public.is_admin()));
create policy jobs_insert_team on public.jobs
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and (select public.is_active_user())
    and public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[])
  );
create policy jobs_update_team on public.jobs
  for update to authenticated
  using (public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[]))
  with check (
    (select public.is_active_user())
    and public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[])
  );
create policy jobs_delete_draft on public.jobs
  for delete to authenticated
  using (status = 'draft' and public.is_company_member(company_id, array['owner', 'recruiter']::public.member_role[]));

-- saved jobs / searches / preferences / data requests: own rows only ------------

create policy saved_jobs_own on public.saved_jobs
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy saved_searches_own on public.saved_searches
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy notification_preferences_own on public.notification_preferences
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy data_requests_select_own on public.data_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy data_requests_insert_own on public.data_requests
  for insert to authenticated with check (user_id = (select auth.uid()));

-- applications ----------------------------------------------------------------

create policy applications_select_candidate on public.applications
  for select to authenticated using (candidate_id = (select auth.uid()));
create policy applications_select_employer on public.applications
  for select to authenticated using (public.is_job_member(job_id));
create policy applications_select_admin on public.applications
  for select to authenticated using ((select public.is_admin()));
create policy applications_insert_candidate on public.applications
  for insert to authenticated
  with check (candidate_id = (select auth.uid()) and public.can_apply(job_id));
-- Status changes; the transition validator decides which change each party may make.
create policy applications_update_candidate on public.applications
  for update to authenticated
  using (candidate_id = (select auth.uid()) and (select public.is_active_user()))
  with check (candidate_id = (select auth.uid()));
create policy applications_update_employer on public.applications
  for update to authenticated
  using ((select public.is_active_user()) and public.is_job_member(job_id, array['owner', 'recruiter']::public.member_role[]))
  with check (public.is_job_member(job_id, array['owner', 'recruiter']::public.member_role[]));

create policy application_status_history_select_party on public.application_status_history
  for select to authenticated using (public.is_application_party(application_id));
create policy application_status_history_select_admin on public.application_status_history
  for select to authenticated using ((select public.is_admin()));

-- employer_notes: hiring team only, never the candidate ---------------------------

create policy employer_notes_select_team on public.employer_notes
  for select to authenticated using (public.is_application_employer(application_id));
create policy employer_notes_insert_team on public.employer_notes
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and public.is_application_employer(application_id, array['owner', 'recruiter']::public.member_role[])
  );
create policy employer_notes_update_author on public.employer_notes
  for update to authenticated
  using (author_id = (select auth.uid()) and public.is_application_employer(application_id))
  with check (author_id = (select auth.uid()));
create policy employer_notes_delete_author on public.employer_notes
  for delete to authenticated
  using (author_id = (select auth.uid()) and public.is_application_employer(application_id));

-- conversations and messages: only the two parties ------------------------------

create policy conversations_select_party on public.conversations
  for select to authenticated
  using (candidate_id = (select auth.uid()) or public.is_company_member(company_id));

create policy messages_select_party on public.messages
  for select to authenticated using (public.is_conversation_party(conversation_id));
create policy messages_insert_party on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and (select public.is_active_user())
    and public.is_conversation_party(conversation_id)
    and (attachment_path is null or attachment_path like conversation_id::text || '/%')
  );
create policy messages_update_recipient on public.messages
  for update to authenticated
  using (public.is_conversation_party(conversation_id) and sender_id is distinct from (select auth.uid()))
  with check (public.is_conversation_party(conversation_id) and sender_id is distinct from (select auth.uid()));

-- notifications -----------------------------------------------------------------

create policy notifications_select_own on public.notifications
  for select to authenticated using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- reviews -----------------------------------------------------------------------

create policy reviews_select_published on public.reviews
  for select to anon, authenticated using (status = 'published');
create policy reviews_select_own on public.reviews
  for select to authenticated using (candidate_id = (select auth.uid()));
create policy reviews_select_admin on public.reviews
  for select to authenticated using ((select public.is_admin()));
create policy reviews_insert_candidate on public.reviews
  for insert to authenticated
  with check (candidate_id = (select auth.uid()) and public.can_review(application_id, company_id));
create policy reviews_update_admin on public.reviews
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- reports -----------------------------------------------------------------------

create policy reports_insert_own on public.reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()) and (select public.is_active_user()));
create policy reports_select_own on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()));
create policy reports_select_admin on public.reports
  for select to authenticated using ((select public.is_admin()));
create policy reports_update_admin on public.reports
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- audit_log: admins read; inserts only through the service role; never updated ---

create policy audit_log_select_admin on public.audit_log
  for select to authenticated using ((select public.is_admin()));

-- login_attempts: RLS enabled with no policies (service role only).
