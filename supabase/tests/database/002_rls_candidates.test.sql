-- Candidates read and write only their own rows.
begin;
select plan(14);
select tests.fixture();

select tests.authenticate_as(tests.fx('cand_a'));

select is((select count(*)::int from public.candidate_profiles where user_id = tests.fx('cand_a')), 1,
  'candidate A reads own candidate profile');
select is((select count(*)::int from public.candidate_profiles where user_id = tests.fx('cand_b')), 0,
  'candidate A cannot read candidate B''s candidate profile');
select is((select count(*)::int from public.profiles where id = tests.fx('cand_b')), 0,
  'candidate A cannot read candidate B''s profile');
select is((select count(*)::int from public.applications where candidate_id = tests.fx('cand_b')), 0,
  'candidate A cannot read candidate B''s applications');
select is((select count(*)::int from public.applications), 1,
  'candidate A sees exactly their own application');
select is((select count(*)::int from public.application_status_history where application_id = tests.fx('app_b_x')), 0,
  'candidate A cannot read candidate B''s status history');

select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jy'), tests.fx('cand_b')),
  '42501', null, 'candidate A cannot apply on behalf of candidate B'
);
select lives_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jy'), tests.fx('cand_a')),
  'candidate A can apply to a published job of a verified company'
);
select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jx_draft'), tests.fx('cand_a')),
  '42501', null, 'candidate cannot apply to a draft job'
);
select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jx_expired'), tests.fx('cand_a')),
  '42501', null, 'candidate cannot apply after the deadline'
);
select throws_ok(
  format($$update public.profiles set role = 'admin' where id = %L$$, tests.fx('cand_a')),
  '42501', null, 'candidate cannot change their own role'
);
select throws_ok(
  format($$update public.candidate_profiles set completeness = 100 where user_id = %L$$, tests.fx('cand_a')),
  '42501', null, 'completeness is server-computed, not client-writable'
);
select throws_ok(
  format($$insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode)
           values (%L, %L, 'Candidate job', 'candidate-job', 'voice', 'voice')$$, tests.fx('co_x'), tests.fx('cand_a')),
  '42501', null, 'candidates cannot post jobs'
);

reset role;
-- An unverified email blocks applying (§7 eligibility).
select tests.set_fx('cand_c', tests.create_user('cand.c@rls.test', 'candidate', false));
select tests.authenticate_as(tests.fx('cand_c'));
select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jx'), tests.fx('cand_c')),
  '42501', null, 'candidate with an unverified email cannot apply'
);

select * from finish();
rollback;
