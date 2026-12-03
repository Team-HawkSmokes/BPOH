-- FR-101 application state machine and append-only history.
begin;
select plan(17);
select tests.fixture();

select is(
  (select array_agg(to_status::text) from public.application_status_history where application_id = tests.fx('app_a_x')),
  array['applied'],
  'applying writes the first history row'
);

select tests.authenticate_as(tests.fx('emp_x'));
select throws_ok(
  format($$update public.applications set status = 'hired' where id = %L$$, tests.fx('app_a_x')),
  'P0409', 'invalid_status_transition: applied -> hired', 'skipping stages is rejected'
);
select throws_ok(
  format($$update public.applications set status = 'interview' where id = %L$$, tests.fx('app_a_x')),
  'P0409', 'invalid_status_transition: applied -> interview', 'applied cannot jump to interview'
);
select lives_ok(format($$update public.applications set status = 'under_review' where id = %L$$, tests.fx('app_a_x')), 'applied -> under_review');
select lives_ok(format($$update public.applications set status = 'assessment' where id = %L$$, tests.fx('app_a_x')), 'under_review -> assessment');
select throws_ok(
  format($$update public.applications set status = 'under_review' where id = %L$$, tests.fx('app_a_x')),
  'P0409', 'invalid_status_transition: assessment -> under_review', 'moving backwards is rejected'
);
select lives_ok(format($$update public.applications set status = 'interview' where id = %L$$, tests.fx('app_a_x')), 'assessment -> interview');
select lives_ok(format($$update public.applications set status = 'offer' where id = %L$$, tests.fx('app_a_x')), 'interview -> offer');
select lives_ok(format($$update public.applications set status = 'hired' where id = %L$$, tests.fx('app_a_x')), 'offer -> hired');
select throws_ok(
  format($$update public.applications set status = 'rejected' where id = %L$$, tests.fx('app_a_x')),
  'P0409', 'invalid_status_transition: hired -> rejected', 'hired is terminal'
);
select throws_ok(
  format($$update public.applications set status = 'withdrawn' where id = %L$$, tests.fx('app_b_x')),
  '42501', 'forbidden: only the candidate can withdraw', 'employers cannot withdraw for the candidate'
);

select tests.authenticate_as(tests.fx('cand_b'));
select throws_ok(
  format($$update public.applications set status = 'under_review' where id = %L$$, tests.fx('app_b_x')),
  '42501', 'forbidden: only the employer can change this status', 'candidates cannot advance their own application'
);
select lives_ok(format($$update public.applications set status = 'withdrawn' where id = %L$$, tests.fx('app_b_x')),
  'the candidate can withdraw');
select throws_ok(
  format($$update public.applications set status = 'applied' where id = %L$$, tests.fx('app_b_x')),
  'P0409', 'invalid_status_transition: withdrawn -> applied', 'withdrawn is terminal'
);

reset role;
select set_config('request.jwt.claims', '', true); -- back to a service-role style call (no JWT)
select is(
  (select array_agg(to_status::text order by created_at) from public.application_status_history where application_id = tests.fx('app_a_x')),
  array['applied', 'under_review', 'assessment', 'interview', 'offer', 'hired'],
  'every change is recorded in order'
);
select is(
  (select changed_by from public.application_status_history where application_id = tests.fx('app_a_x') and to_status = 'hired'),
  tests.fx('emp_x'),
  'history records who made the change'
);

-- Service-role calls (no JWT) attribute the actor via app.actor_id.
select set_config('app.actor_id', tests.fx('emp_y')::text, true);
update public.applications set status = 'rejected' where id = tests.fx('app_b_y');
select is(
  (select changed_by from public.application_status_history where application_id = tests.fx('app_b_y') and to_status = 'rejected'),
  tests.fx('emp_y'),
  'service-role changes record app.actor_id'
);

select * from finish();
rollback;
