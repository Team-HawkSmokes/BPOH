-- Anonymous visitors read only published jobs of verified companies, verified companies and published reviews.
begin;
select plan(13);
select tests.fixture();

select tests.as_anon();

select ok((select count(*) from public.jobs) > 0, 'anon can read jobs');
select is((select count(*)::int from public.jobs where status <> 'published'), 0,
  'anon sees only published jobs');
select is((select count(*)::int from public.jobs where id in (tests.fx('jx_draft'), tests.fx('jy_draft'), tests.fx('jp_draft'))), 0,
  'draft jobs are hidden from anon');
select is((select count(*)::int from public.jobs where id = tests.fx('jx_expired')), 0,
  'jobs past their deadline are hidden from anon');
select is((select count(*)::int from public.jobs where id = tests.fx('jx')), 1,
  'a published job of a verified company is public');
select is((select count(*)::int from public.jobs j where not exists (
            select 1 from public.companies c where c.id = j.company_id)), 0,
  'every public job belongs to a company anon can see (verified)');
select is((select count(*)::int from public.companies where verification_status <> 'verified'), 0,
  'anon sees only verified companies');
select is((select count(*)::int from public.reviews where status <> 'published'), 0,
  'anon sees only published reviews');

select throws_ok('select count(*) from public.applications', '42501', null, 'anon cannot read applications');
select throws_ok('select count(*) from public.profiles', '42501', null, 'anon cannot read profiles');
select throws_ok('select count(*) from public.audit_log', '42501', null, 'anon cannot read the audit log');
select throws_ok('select count(*) from public.employer_notes', '42501', null, 'anon cannot read employer notes');
select throws_ok(
  format($$insert into public.jobs (company_id, title, slug, process_type, work_mode) values (%L, 'Anon job', 'anon-job', 'voice', 'voice')$$,
         tests.fx('co_x')),
  '42501', null, 'anon cannot post jobs'
);

select * from finish();
rollback;
