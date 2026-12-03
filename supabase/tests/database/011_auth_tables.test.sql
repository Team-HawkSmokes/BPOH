-- Phase 3B server-only auth tables: no browser role can read or write them.
begin;
select plan(14);
select tests.fixture();

select has_column('public', 'profiles', 'privacy_consented_at', 'profiles records privacy consent');

insert into public.auth_email_tokens (user_id, purpose, token_hash, expires_at)
values (tests.fx('cand_a'), 'reset_password', repeat('a', 64), now() + interval '60 minutes');
insert into public.mfa_recovery_codes (user_id, code_hash) values (tests.fx('emp_x'), repeat('b', 64));
insert into public.login_attempts (email_hash, ip, success) values (repeat('c', 64), '203.0.113.7', false);

select throws_ok(
  $$insert into public.auth_email_tokens (user_id, purpose, token_hash, expires_at)
    values (gen_random_uuid(), 'magic', repeat('d', 64), now())$$,
  '23514', null, 'token purpose is limited to verify_email and reset_password'
);

-- authenticated (even the token's owner)
select tests.authenticate_as(tests.fx('cand_a'));
select throws_ok('select count(*) from public.auth_email_tokens', '42501', null, 'authenticated cannot read email tokens');
select throws_ok('select count(*) from public.mfa_recovery_codes', '42501', null, 'authenticated cannot read recovery codes');
select throws_ok('select count(*) from public.login_attempts', '42501', null, 'authenticated cannot read login attempts');
select throws_ok(
  format($$insert into public.auth_email_tokens (user_id, purpose, token_hash, expires_at) values (%L, 'verify_email', repeat('e', 64), now())$$, tests.fx('cand_a')),
  '42501', null, 'authenticated cannot create email tokens'
);
select throws_ok('update public.auth_email_tokens set used_at = null', '42501', null, 'authenticated cannot reuse email tokens');
select throws_ok(
  $$insert into public.login_attempts (email_hash, success) values (repeat('f', 64), true)$$,
  '42501', null, 'authenticated cannot write login attempts'
);
reset role;

select tests.authenticate_as(tests.fx('admin'));
select throws_ok('select count(*) from public.auth_email_tokens', '42501', null, 'admins cannot read email tokens either');
select throws_ok('select count(*) from public.mfa_recovery_codes', '42501', null, 'admins cannot read recovery codes either');
reset role;

-- anon
select tests.as_anon();
select throws_ok('select count(*) from public.auth_email_tokens', '42501', null, 'anon cannot read email tokens');
select throws_ok('select count(*) from public.mfa_recovery_codes', '42501', null, 'anon cannot read recovery codes');
select throws_ok('select count(*) from public.login_attempts', '42501', null, 'anon cannot read login attempts');
reset role;

-- the service connection (postgres) can
select is((select count(*)::int from public.auth_email_tokens where token_hash = repeat('a', 64)), 1,
  'the API service connection reads email tokens');

select * from finish();
rollback;
