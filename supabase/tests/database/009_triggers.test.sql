-- Signup, conversation, rating, completeness, search vector, publish guard, SLA and messaging triggers.
begin;
select plan(18);
select tests.fixture();

-- Signup -> profile
select tests.set_fx('sneaky', tests.create_user('sneaky@rls.test', 'admin'));
select is((select role::text from public.profiles where id = tests.fx('sneaky')), 'candidate',
  'signup metadata can never create an admin');
select is((select count(*)::int from public.candidate_profiles where user_id = tests.fx('sneaky')), 1,
  'candidate signup creates a candidate profile');
select is((select role::text from public.profiles where id = tests.fx('emp_x')), 'employer',
  'employer signup creates an employer profile');
select is((select count(*)::int from public.candidate_profiles where user_id = tests.fx('emp_x')), 0,
  'employers get no candidate profile');
select tests.set_fx('unconfirmed', tests.create_user('later@rls.test', 'candidate', false));
update auth.users set email_confirmed_at = now() where id = tests.fx('unconfirmed');
select isnt((select email_verified_at from public.profiles where id = tests.fx('unconfirmed')), null,
  'email confirmation is mirrored to profiles.email_verified_at');

-- Company owner membership and auto-created conversation
select is((select member_role::text from public.company_members where company_id = tests.fx('co_x') and user_id = tests.fx('emp_x')), 'owner',
  'creating a company makes the owner a member');
select results_eq(
  format($$select candidate_id, company_id from public.conversations where application_id = %L$$, tests.fx('app_a_x')),
  format($$values (%L::uuid, %L::uuid)$$, tests.fx('cand_a'), tests.fx('co_x')),
  'applying creates the candidate-company conversation'
);
select isnt((select last_message_at from public.conversations where id = tests.fx('conv_a_x')), null,
  'a new message updates conversations.last_message_at');

-- Reviews: eligibility and rating aggregate
select tests.authenticate_as(tests.fx('cand_b'));
select throws_ok(
  format($$insert into public.reviews (company_id, candidate_id, application_id, payment_reliability, training, management)
           values (%L, %L, %L, 5, 5, 5)$$, tests.fx('co_y'), tests.fx('cand_b'), tests.fx('app_b_y')),
  '42501', null, 'a candidate cannot review before reaching interview'
);
select tests.authenticate_as(tests.fx('emp_x'));
update public.applications set status = 'under_review' where id = tests.fx('app_a_x');
update public.applications set status = 'assessment' where id = tests.fx('app_a_x');
update public.applications set status = 'interview' where id = tests.fx('app_a_x');
select tests.authenticate_as(tests.fx('cand_a'));
select lives_ok(
  format($$insert into public.reviews (company_id, candidate_id, application_id, payment_reliability, training, management, comment)
           values (%L, %L, %L, 5, 4, 3, 'Fair interview')$$, tests.fx('co_x'), tests.fx('cand_a'), tests.fx('app_a_x')),
  'a candidate who reached interview can review the company'
);
reset role;
select results_eq(
  format($$select rating_avg, rating_count from public.companies where id = %L$$, tests.fx('co_x')),
  $$values (4.00::numeric(3, 2), 1)$$,
  'company rating is the mean of the three ratings'
);
update public.reviews set status = 'hidden' where application_id = tests.fx('app_a_x');
select results_eq(
  format($$select rating_avg, rating_count from public.companies where id = %L$$, tests.fx('co_x')),
  $$values (0.00::numeric(3, 2), 0)$$,
  'hidden reviews leave the aggregate'
);

-- Candidate completeness
select is((select completeness from public.candidate_profiles where user_id = tests.fx('cand_a')), 0,
  'an empty profile is 0% complete');
update public.candidate_profiles
set headline = 'Support agent', languages = '[{"code": "en", "proficiency": "C1"}]', tools = array['Zendesk'],
    availability = '{"mon": [9, 10], "tue": [], "wed": [], "thu": [], "fri": [], "sat": [], "sun": []}'
where user_id = tests.fx('cand_a');
select is((select completeness from public.candidate_profiles where user_id = tests.fx('cand_a')), 40,
  'completeness is recomputed on update (4 of 10 sections)');

-- Search vector, company rename and publish guard
select ok((select search @@ websearch_to_tsquery('english', 'zendesk support') from public.jobs where id = tests.fx('jx')),
  'jobs.search covers title and tools');
update public.companies set name = 'Renamed Horizon Corp' where id = tests.fx('co_x');
select ok((select search @@ to_tsquery('english', 'horizon') from public.jobs where id = tests.fx('jx')),
  'renaming a company refreshes its jobs'' search vectors');
select throws_ok(
  format($$update public.jobs set status = 'published' where id = %L$$, tests.fx('jp_draft')),
  '42501', 'company_not_verified: publishing requires a verified company', 'jobs of unverified companies cannot be published'
);

-- Reports SLA
insert into public.reports (reporter_id, target_type, target_id, reason)
values (tests.fx('cand_a'), 'job', tests.fx('jx'), 'scam');
select is((select sla_due_at - created_at from public.reports where reporter_id = tests.fx('cand_a')), interval '24 hours',
  'reports are due 24h after creation');

select * from finish();
rollback;
