-- FR-104: one application per job per candidate.
begin;
select plan(4);
select tests.fixture();

select tests.authenticate_as(tests.fx('cand_a'));
select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jx'), tests.fx('cand_a')),
  '23505', 'already_applied: You already applied to this job', 'a candidate cannot apply twice'
);
reset role;
select set_config('request.jwt.claims', '', true); -- service-role style call (no JWT)

select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jx'), tests.fx('cand_a')),
  '23505', 'already_applied: You already applied to this job', 'the service role cannot create a duplicate either'
);
select is((select count(*)::int from public.applications where job_id = tests.fx('jx') and candidate_id = tests.fx('cand_a')), 1,
  'exactly one application remains');
select throws_ok(
  format($$insert into public.applications (job_id, candidate_id) values (%L, %L)$$, tests.fx('jy'), tests.fx('emp_x')),
  '42501', 'not_a_candidate: only candidates can apply', 'employers cannot apply, even through the service role'
);

select * from finish();
rollback;
