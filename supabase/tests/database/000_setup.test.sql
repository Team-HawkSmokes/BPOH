-- Test helpers for the pgTAP suite (run first; committed so later files can use them).
-- They live in a separate "tests" schema that only exists in the local/CI test database
-- (`supabase db reset` removes it). Fixture rows are created inside each test file's
-- transaction and rolled back.

begin;

create extension if not exists pgtap with schema extensions;
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

-- Creates an auth user (the signup trigger creates the profile) and returns its id.
create or replace function tests.create_user(p_email text, p_role text default 'candidate', p_confirmed boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
begin
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', p_email, '',
          case when p_confirmed then now() end, '{}'::jsonb,
          jsonb_build_object('role', p_role, 'full_name', split_part(p_email, '@', 1)), now(), now());
  return v_id;
end;
$$;

-- Switch the current transaction to an authenticated user (as PostgREST does with a JWT).
create or replace function tests.authenticate_as(p_user_id uuid)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;

create or replace function tests.as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
end;
$$;

-- Fixture ids are stored as transaction-local settings so any role can read them.
create or replace function tests.fx(p_key text)
returns uuid
language sql
stable
as $$
  select current_setting('fx.' || p_key)::uuid;
$$;

create or replace function tests.set_fx(p_key text, p_id uuid)
returns uuid
language plpgsql
as $$
begin
  perform set_config('fx.' || p_key, p_id::text, true);
  return p_id;
end;
$$;

-- Standard world used by the RLS tests (call as postgres, inside the test transaction):
--   cand_a, cand_b            candidates
--   emp_x (owner) + viewer_x  company X (verified);  emp_y owner of company Y (verified)
--   emp_p                     owner of company P (pending)
--   admin                     admin
--   jobs: jx (published), jx_draft, jx_expired (published, past deadline), jy (published), jy_draft, jp_draft
--   applications: app_a_x (cand_a -> jx), app_b_x (cand_b -> jx), app_b_y (cand_b -> jy)
--   employer notes on app_a_x (by emp_x) and app_b_y (by emp_y); one message in app_a_x's conversation
create or replace function tests.fixture()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x uuid; v_y uuid; v_p uuid; v_id uuid;
begin
  perform tests.set_fx('cand_a', tests.create_user('cand.a@rls.test', 'candidate'));
  perform tests.set_fx('cand_b', tests.create_user('cand.b@rls.test', 'candidate'));
  perform tests.set_fx('emp_x', tests.create_user('emp.x@rls.test', 'employer'));
  perform tests.set_fx('viewer_x', tests.create_user('viewer.x@rls.test', 'employer'));
  perform tests.set_fx('emp_y', tests.create_user('emp.y@rls.test', 'employer'));
  perform tests.set_fx('emp_p', tests.create_user('emp.p@rls.test', 'employer'));
  perform tests.set_fx('admin', tests.create_user('admin@rls.test', 'candidate'));
  update public.profiles set role = 'admin' where id = tests.fx('admin');

  insert into public.companies (owner_id, name, slug, verification_status, verified_at)
  values (tests.fx('emp_x'), 'Test Company X', 'test-company-x', 'verified', now()) returning id into v_x;
  insert into public.companies (owner_id, name, slug, verification_status, verified_at)
  values (tests.fx('emp_y'), 'Test Company Y', 'test-company-y', 'verified', now()) returning id into v_y;
  insert into public.companies (owner_id, name, slug, verification_status)
  values (tests.fx('emp_p'), 'Test Company P', 'test-company-p', 'pending') returning id into v_p;
  perform tests.set_fx('co_x', v_x);
  perform tests.set_fx('co_y', v_y);
  perform tests.set_fx('co_p', v_p);
  insert into public.company_members (company_id, user_id, member_role) values (v_x, tests.fx('viewer_x'), 'viewer');

  insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode, tools, description, status)
  values (v_x, tests.fx('emp_x'), 'Zendesk Support Agent', 'test-jx', 'customer_service', 'voice',
          array['Zendesk'], 'Help customers by phone.', 'published')
  returning id into v_id;
  perform tests.set_fx('jx', v_id);
  insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode, status)
  values (v_x, tests.fx('emp_x'), 'Draft role X', 'test-jx-draft', 'data_entry', 'non_voice', 'draft')
  returning id into v_id;
  perform tests.set_fx('jx_draft', v_id);
  insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode, status, published_at, expires_at)
  values (v_x, tests.fx('emp_x'), 'Expired role X', 'test-jx-expired', 'data_entry', 'non_voice', 'published',
          now() - interval '40 days', now() - interval '10 days')
  returning id into v_id;
  perform tests.set_fx('jx_expired', v_id);
  insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode, status)
  values (v_y, tests.fx('emp_y'), 'Claims Associate Y', 'test-jy', 'healthcare_bpo', 'non_voice', 'published')
  returning id into v_id;
  perform tests.set_fx('jy', v_id);
  insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode, status)
  values (v_y, tests.fx('emp_y'), 'Draft role Y', 'test-jy-draft', 'tech_support', 'voice', 'draft')
  returning id into v_id;
  perform tests.set_fx('jy_draft', v_id);
  insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode, status)
  values (v_p, tests.fx('emp_p'), 'Pending company role', 'test-jp-draft', 'voice', 'voice', 'draft')
  returning id into v_id;
  perform tests.set_fx('jp_draft', v_id);

  insert into public.applications (job_id, candidate_id) values (tests.fx('jx'), tests.fx('cand_a'))
  returning id into v_id;
  perform tests.set_fx('app_a_x', v_id);
  insert into public.applications (job_id, candidate_id) values (tests.fx('jx'), tests.fx('cand_b'))
  returning id into v_id;
  perform tests.set_fx('app_b_x', v_id);
  insert into public.applications (job_id, candidate_id) values (tests.fx('jy'), tests.fx('cand_b'))
  returning id into v_id;
  perform tests.set_fx('app_b_y', v_id);

  insert into public.employer_notes (application_id, author_id, body)
  values (tests.fx('app_a_x'), tests.fx('emp_x'), 'Private note about candidate A'),
         (tests.fx('app_b_y'), tests.fx('emp_y'), 'Private note about candidate B');

  perform tests.set_fx('conv_a_x', (select c.id from public.conversations c where c.application_id = tests.fx('app_a_x')));
  insert into public.messages (conversation_id, sender_id, body)
  values (tests.fx('conv_a_x'), tests.fx('emp_x'), 'Hello from company X');
end;
$$;

-- EXPLAIN output as text, for plan assertions.
create or replace function tests.explain(p_query text)
returns text
language plpgsql
as $$
declare
  v_line text;
  v_out text := '';
begin
  for v_line in execute 'explain ' || p_query loop
    v_out := v_out || v_line || E'\n';
  end loop;
  return v_out;
end;
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;
revoke execute on function tests.fixture(), tests.create_user(text, text, boolean) from anon, authenticated, service_role;

select plan(1);
select has_function('tests', 'fixture', 'test helpers are installed');
select * from finish();

commit;
