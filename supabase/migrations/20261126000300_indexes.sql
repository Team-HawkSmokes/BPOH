-- RemoteBPO Hub: indexes (BUILD_SPEC §6) plus supporting indexes for foreign keys and RLS lookups.

-- Search
create index jobs_search_idx on public.jobs using gin (search);
create index jobs_tools_idx on public.jobs using gin (tools);
create index jobs_required_languages_idx on public.jobs using gin (required_languages jsonb_path_ops);

-- Listed in the spec
create index jobs_status_published_at_idx on public.jobs (status, published_at desc);
create index jobs_process_type_idx on public.jobs (process_type);
create index jobs_company_id_idx on public.jobs (company_id);
create index jobs_salary_idx on public.jobs (salary_min, salary_max);
create index applications_job_status_idx on public.applications (job_id, status);
create index notifications_user_read_idx on public.notifications (user_id, read_at);
create index messages_conversation_created_idx on public.messages (conversation_id, created_at);

-- Foreign keys and policy lookups
create index applications_candidate_idx on public.applications (candidate_id);
create index company_members_user_idx on public.company_members (user_id);
create index companies_owner_idx on public.companies (owner_id);
create index companies_verification_idx on public.companies (verification_status);
create index company_invites_company_idx on public.company_invites (company_id);
create index company_verifications_company_idx on public.company_verifications (company_id, submitted_at desc);
create index application_status_history_app_idx on public.application_status_history (application_id, created_at);
create index employer_notes_application_idx on public.employer_notes (application_id);
create index conversations_candidate_idx on public.conversations (candidate_id);
create index conversations_company_idx on public.conversations (company_id);
create index saved_jobs_job_idx on public.saved_jobs (job_id);
create index saved_searches_user_idx on public.saved_searches (user_id);
create index typing_attempts_user_idx on public.typing_attempts (user_id, created_at desc);
create index reviews_company_status_idx on public.reviews (company_id, status);
create index reviews_candidate_idx on public.reviews (candidate_id);
create index reports_status_sla_idx on public.reports (status, sla_due_at);
create index reports_target_idx on public.reports (target_type, target_id);
create index audit_log_actor_created_idx on public.audit_log (actor_id, created_at desc);
create index audit_log_action_created_idx on public.audit_log (action, created_at desc);
create index data_requests_user_idx on public.data_requests (user_id);
create index login_attempts_email_created_idx on public.login_attempts (email_hash, created_at desc);
create index login_attempts_ip_created_idx on public.login_attempts (ip, created_at desc);
