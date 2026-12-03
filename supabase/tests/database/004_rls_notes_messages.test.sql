-- Employer notes are never visible to candidates; messages only to the two parties.
begin;
select plan(12);
select tests.fixture();

select tests.authenticate_as(tests.fx('cand_a'));
select is((select count(*)::int from public.employer_notes), 0,
  'candidate A cannot read employer notes, even on their own application');
select throws_ok(
  format($$insert into public.employer_notes (application_id, author_id, body) values (%L, %L, 'self note')$$,
         tests.fx('app_a_x'), tests.fx('cand_a')),
  '42501', null, 'candidates cannot write employer notes'
);
select is((select count(*)::int from public.messages where conversation_id = tests.fx('conv_a_x')), 1,
  'candidate A reads messages in their conversation');
select lives_ok(
  format($$insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'Thanks!')$$,
         tests.fx('conv_a_x'), tests.fx('cand_a')),
  'candidate A can reply in their conversation'
);
select throws_ok(
  format($$insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'Spoofed')$$,
         tests.fx('conv_a_x'), tests.fx('emp_x')),
  '42501', null, 'candidate A cannot send as the employer'
);

select tests.authenticate_as(tests.fx('emp_x'));
select is((select count(*)::int from public.employer_notes where application_id = tests.fx('app_a_x')), 1,
  'the hiring team reads its notes');
select is((select count(*)::int from public.messages where conversation_id = tests.fx('conv_a_x')), 2,
  'the employer reads both messages');

select tests.authenticate_as(tests.fx('cand_b'));
select is((select count(*)::int from public.messages where conversation_id = tests.fx('conv_a_x')), 0,
  'candidate B cannot read candidate A''s messages');
select is((select count(*)::int from public.conversations where id = tests.fx('conv_a_x')), 0,
  'candidate B cannot see candidate A''s conversation');
select throws_ok(
  format($$insert into public.messages (conversation_id, sender_id, body) values (%L, %L, 'Intrusion')$$,
         tests.fx('conv_a_x'), tests.fx('cand_b')),
  '42501', null, 'candidate B cannot post into candidate A''s conversation'
);

select tests.authenticate_as(tests.fx('emp_y'));
select is((select count(*)::int from public.messages where conversation_id = tests.fx('conv_a_x')), 0,
  'another company cannot read the conversation');

select tests.authenticate_as(tests.fx('admin'));
select is((select count(*)::int from public.messages where conversation_id = tests.fx('conv_a_x')), 0,
  'messages are private to the two parties (not even admins read them via RLS)');

select * from finish();
rollback;
