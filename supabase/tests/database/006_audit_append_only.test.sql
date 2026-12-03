-- audit_log and application_status_history are append-only for every role.
begin;
select plan(14);
select tests.fixture();

insert into public.audit_log (actor_id, action, target_type, target_id, metadata)
values (tests.fx('admin'), 'test.action', 'company', tests.fx('co_x'), '{"evidence": "test"}');

-- postgres (superuser) is blocked by the trigger
select throws_ok($$update public.audit_log set action = 'tampered'$$, '42501', null, 'postgres cannot UPDATE audit_log');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'postgres cannot DELETE from audit_log');
select throws_ok($$truncate public.audit_log$$, '42501', null, 'postgres cannot TRUNCATE audit_log');

-- service role: may insert, never update or delete
set local role service_role;
select lives_ok(
  $$insert into public.audit_log (action, target_type, metadata) values ('service.insert', 'system', '{}')$$,
  'service role can insert audit rows'
);
select throws_ok($$update public.audit_log set action = 'tampered'$$, '42501', null, 'service role cannot UPDATE audit_log');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'service role cannot DELETE from audit_log');
reset role;

-- authenticated (even an admin): read-only
select tests.authenticate_as(tests.fx('admin'));
select ok((select count(*) from public.audit_log) >= 2, 'admins can read the audit log');
select throws_ok(
  $$insert into public.audit_log (action, target_type, metadata) values ('client.insert', 'system', '{}')$$,
  '42501', null, 'authenticated users cannot insert audit rows (service role only)'
);
select throws_ok($$update public.audit_log set action = 'tampered'$$, '42501', null, 'admins cannot UPDATE audit_log');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'admins cannot DELETE from audit_log');

select tests.authenticate_as(tests.fx('cand_a'));
select is((select count(*)::int from public.audit_log), 0, 'non-admins see no audit rows');
reset role;

-- status history is immutable too, except when its application is deleted (cascade)
select throws_ok($$update public.application_status_history set note = 'tampered'$$, '42501', null,
  'status history cannot be updated');
select throws_ok($$delete from public.application_status_history$$, '42501', null,
  'status history cannot be deleted directly');
delete from public.applications where id = tests.fx('app_b_y');
select is((select count(*)::int from public.application_status_history where application_id = tests.fx('app_b_y')), 0,
  'history is removed only by cascading from its deleted application');

select * from finish();
rollback;
