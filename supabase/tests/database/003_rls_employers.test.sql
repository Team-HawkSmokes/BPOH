-- Employers are scoped to their own company.
begin;
select plan(16);
select tests.fixture();

select tests.authenticate_as(tests.fx('emp_x'));

select is((select count(*)::int from public.applications where id = tests.fx('app_a_x')), 1,
  'employer X reads applications to its own job');
select is((select count(*)::int from public.applications where id = tests.fx('app_b_y')), 0,
  'employer X cannot read company Y''s applications');
select is((select count(*)::int from public.candidate_profiles where user_id = tests.fx('cand_a')), 1,
  'employer X reads profiles of its applicants');
select is((select count(*)::int from public.candidate_profiles cp
           where cp.user_id = tests.fx('cand_b') and not exists (
             select 1 from public.applications a where a.candidate_id = cp.user_id and a.job_id = tests.fx('jx'))), 0,
  'employer X cannot read a candidate who only applied elsewhere (sanity)');
select is((select count(*)::int from public.employer_notes where application_id = tests.fx('app_b_y')), 0,
  'employer X cannot read company Y''s notes');
select is((select count(*)::int from public.jobs where id = tests.fx('jy_draft')), 0,
  'employer X cannot read company Y''s draft jobs');
select is((select count(*)::int from public.jobs where id = tests.fx('jx_draft')), 1,
  'employer X reads its own draft jobs');
select is((select count(*)::int from public.company_verifications where company_id = tests.fx('co_y')), 0,
  'employer X cannot read company Y''s verification documents');

select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jy'), tests.fx('emp_x')),
  '42501', null, 'employers cannot apply'
);
select throws_ok(
  format($$update public.companies set verification_status = 'verified' where id = %L$$, tests.fx('co_x')),
  '42501', null, 'employers cannot set their own verification status'
);
select throws_ok(
  format($$insert into public.jobs (company_id, created_by, title, slug, process_type, work_mode)
           values (%L, %L, 'Job for Y', 'job-for-y', 'voice', 'voice')$$, tests.fx('co_y'), tests.fx('emp_x')),
  '42501', null, 'employer X cannot post jobs for company Y'
);

-- Cross-company status change affects nothing.
update public.applications set status = 'under_review' where id = tests.fx('app_b_y');
select lives_ok(
  format($$update public.applications set status = 'under_review' where id = %L$$, tests.fx('app_a_x')),
  'employer X can move its own applicant forward'
);

select tests.authenticate_as(tests.fx('viewer_x'));
update public.applications set status = 'rejected' where id = tests.fx('app_b_x');
select is((select count(*)::int from public.applications where id = tests.fx('app_a_x')), 1,
  'a viewer of company X can read its applications');

reset role;
select is((select status::text from public.applications where id = tests.fx('app_b_y')), 'applied',
  'employer X''s update of company Y''s application changed nothing');
select is((select status::text from public.applications where id = tests.fx('app_a_x')), 'under_review',
  'employer X''s own update applied');
select is((select status::text from public.applications where id = tests.fx('app_b_x')), 'applied',
  'a viewer cannot change application status');

select * from finish();
rollback;
