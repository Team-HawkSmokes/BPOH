-- Schema guards: RLS everywhere, required indexes, constraints and storage buckets.
begin;
select plan(25);

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity),
  0,
  'RLS is enabled on every public table'
);

select is(
  array(
    select c.relname::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)
    order by 1
  ),
  array['auth_email_tokens', 'login_attempts', 'mfa_recovery_codes'],
  'every public table except the service-only auth tables has explicit policies'
);

select tables_are('public', array[
  'profiles', 'candidate_profiles', 'typing_texts', 'typing_attempts', 'companies', 'company_members',
  'company_invites', 'company_verifications', 'jobs', 'saved_jobs', 'saved_searches', 'applications',
  'application_status_history', 'employer_notes', 'conversations', 'messages', 'notifications',
  'notification_preferences', 'reviews', 'reports', 'audit_log', 'data_requests', 'login_attempts',
  'auth_email_tokens', 'mfa_recovery_codes'
], 'all §6 tables (plus the Phase 3B auth tables) exist');

select index_is_type('public', 'jobs', 'jobs_search_idx', 'gin', 'jobs.search has a GIN index');
select index_is_type('public', 'jobs', 'jobs_tools_idx', 'gin', 'jobs.tools has a GIN index');
select index_is_type('public', 'jobs', 'jobs_required_languages_idx', 'gin', 'jobs.required_languages has a GIN index');
select has_index('public', 'jobs', 'jobs_status_published_at_idx', array['status', 'published_at'], 'jobs (status, published_at)');
select has_index('public', 'jobs', 'jobs_process_type_idx', 'process_type', 'jobs (process_type)');
select has_index('public', 'jobs', 'jobs_company_id_idx', 'company_id', 'jobs (company_id)');
select has_index('public', 'jobs', 'jobs_salary_idx', array['salary_min', 'salary_max'], 'jobs (salary_min, salary_max)');
select has_index('public', 'applications', 'applications_job_status_idx', array['job_id', 'status'], 'applications (job_id, status)');
select has_index('public', 'notifications', 'notifications_user_read_idx', array['user_id', 'read_at'], 'notifications (user_id, read_at)');
select has_index('public', 'messages', 'messages_conversation_created_idx', array['conversation_id', 'created_at'], 'messages (conversation_id, created_at)');

select col_is_unique('public', 'applications', array['job_id', 'candidate_id'], 'UNIQUE(job_id, candidate_id)');
select col_is_unique('public', 'saved_jobs', array['user_id', 'job_id'], 'saved_jobs unique pair');
select col_is_unique('public', 'reviews', 'application_id', 'one review per application');
select col_is_unique('public', 'conversations', 'application_id', 'one conversation per application');

-- CHECK constraints
select tests.set_fx('emp', tests.create_user('schema.emp@rls.test', 'employer'));
insert into public.companies (owner_id, name, slug, verification_status)
values (tests.fx('emp'), 'Schema Co', 'schema-co', 'verified');

select throws_ok(
  $$insert into public.jobs (company_id, title, slug, process_type, work_mode, salary_min, salary_max)
    select id, 'Bad salary job', 'bad-salary-job', 'voice', 'voice', 2000, 1000 from public.companies where slug = 'schema-co'$$,
  '23514', null, 'salary_min must be <= salary_max'
);
select throws_ok(
  $$insert into public.jobs (company_id, title, slug, process_type, work_mode, pay_period)
    select id, 'Weekly pay job', 'weekly-pay-job', 'voice', 'voice', 'week' from public.companies where slug = 'schema-co'$$,
  '23514', null, 'pay period is monthly'
);
select throws_ok(
  $$insert into public.reviews (company_id, candidate_id, application_id, payment_reliability, training, management)
    values (gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), 6, 3, 3)$$,
  '23514', null, 'ratings must be between 1 and 5'
);

-- Storage buckets: private, 5 MB, MIME allow-lists
select results_eq(
  $$select id, public, file_size_limit from storage.buckets
    where id in ('resumes', 'avatars_logos', 'verification_docs', 'message_attachments', 'exports') order by id$$,
  $$values ('avatars_logos', false, 5242880::bigint), ('exports', false, 5242880::bigint),
           ('message_attachments', false, 5242880::bigint), ('resumes', false, 5242880::bigint),
           ('verification_docs', false, 5242880::bigint)$$,
  'all five buckets are private with a 5 MB limit'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'resumes'),
  array['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  'resumes accept PDF/DOC/DOCX only'
);
select is(
  (select allowed_mime_types from storage.buckets where id = 'avatars_logos'),
  array['image/png', 'image/jpeg', 'image/webp'],
  'avatars/logos accept PNG/JPG/WebP only'
);
select is(
  (select count(*)::int from storage.buckets where id in ('resumes', 'avatars_logos', 'verification_docs', 'message_attachments', 'exports')
     and (allowed_mime_types is null or cardinality(allowed_mime_types) = 0)),
  0,
  'every bucket has a MIME allow-list'
);

select enum_has_labels(
  'public', 'data_request_status', array['pending', 'processing', 'completed', 'failed', 'cancelled'],
  'a deletion request can be recorded as cancelled'
);

select * from finish();
rollback;
