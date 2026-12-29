-- RemoteBPO Hub: local development seed (BUILD_SPEC §14).
-- Idempotent: fixed ids (literal or pg_temp.seed_uuid-derived) and ON CONFLICT DO NOTHING, so running it twice
-- changes nothing. Applied automatically by `supabase db reset`; files referenced by
-- resume/verification paths are uploaded by supabase/seed-files.mjs (`pnpm db:reset` runs both).
--
-- All accounts are fictional @remotebpo.test addresses for LOCAL development only.
-- Shared password (documented in README): RemoteBpo!2026

-- Local-only guard -----------------------------------------------------------------
-- Aborts the whole seed unless this is the local Supabase CLI stack:
--   1. the database carries the CLI's public default JWT secret, which no real project may use;
--   2. no account outside @remotebpo.test exists (a database with real users is never seeded).
do $$
begin
  if coalesce(current_setting('app.settings.jwt_secret', true), '') <> 'super-secret-jwt-token-with-at-least-32-characters-long' then
    raise exception 'seed.sql refused: this is not the local Supabase stack';
  end if;
  if exists (select 1 from auth.users where email not like '%@remotebpo.test') then
    raise exception 'seed.sql refused: the database contains accounts outside @remotebpo.test';
  end if;
end;
$$;

-- Helpers (session-scoped, dropped automatically) ---------------------------------

-- Deterministic id for a seed key, shaped as an RFC 9562 version-4 UUID (version nibble 4,
-- variant 10xx). A bare md5()::uuid has arbitrary version/variant bits, which the API's UUID
-- validation rightly rejects, so seeded rows could not be opened through any route.
create function pg_temp.seed_uuid(p text)
returns uuid
language sql
immutable
as $$
  select (
    substr(h, 1, 12) || '4' || substr(h, 14, 3)
    || substr('89ab', (get_byte(decode(substr(h, 17, 2), 'hex'), 0) % 4) + 1, 1)
    || substr(h, 18, 15)
  )::uuid
  from (select md5(p) as h) x;
$$;

create function pg_temp.seed_user(p_id uuid, p_email text, p_name text, p_role text)
returns void
language plpgsql
as $$
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    email_change_token_current, phone_change, phone_change_token, reauthentication_token
  ) values (
    '00000000-0000-0000-0000-000000000000', p_id, 'authenticated', 'authenticated', p_email,
    extensions.crypt('RemoteBpo!2026', extensions.gen_salt('bf', 12)), now(),
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_build_object('role', p_role, 'full_name', p_name), now(), now(),
    '', '', '', '', '', '', '', ''
  )
  on conflict (id) do nothing;

  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (
    p_id, p_id, p_id::text,
    jsonb_build_object('sub', p_id::text, 'email', p_email, 'email_verified', true),
    'email', now(), now(), now()
  )
  on conflict do nothing;
end;
$$;

-- Weekly availability in the shared format: {mon..sun: start hours 0-23}; wraps past midnight.
create function pg_temp.avail(p_start int, p_len int, p_days text[])
returns jsonb
language sql
as $$
  select jsonb_object_agg(
    d,
    case when d = any (p_days)
      then to_jsonb(array(select distinct h % 24 from generate_series(p_start, p_start + p_len - 1) h order by 1))
      else '[]'::jsonb
    end
  )
  from unnest(array['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']) d;
$$;

create function pg_temp.langs(p text)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', split_part(x, ':', 1), 'proficiency', split_part(x, ':', 2))), '[]'::jsonb)
  from unnest(string_to_array(p, ',')) x;
$$;

create function pg_temp.req_langs(p text)
returns jsonb
language sql
as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', split_part(x, ':', 1), 'minProficiency', split_part(x, ':', 2))), '[]'::jsonb)
  from unnest(string_to_array(p, ',')) x;
$$;

create function pg_temp.lang_label(p text)
returns text
language sql
as $$
  select string_agg(
    case split_part(x, ':', 1)
      when 'en' then 'English' when 'es' then 'Spanish' when 'de' then 'German' when 'fr' then 'French'
      else upper(split_part(x, ':', 1))
    end || ' ' || case split_part(x, ':', 2) when 'native' then '(native)' else split_part(x, ':', 2) end,
    ', '
  )
  from unnest(string_to_array(p, ',')) x;
$$;

-- Users -------------------------------------------------------------------------
-- 00000000-0000-4000-a000-0000000000NN : 01 admin, 11-14 employers, 21-32 candidates

select pg_temp.seed_user(v.id::uuid, v.email, v.name, v.role)
from (values
  ('00000000-0000-4000-a000-000000000001', 'admin@remotebpo.test', 'Morgan Admin', 'admin'),
  ('00000000-0000-4000-a000-000000000011', 'employer.cloudstaff@remotebpo.test', 'Jordan Hale', 'employer'),
  ('00000000-0000-4000-a000-000000000012', 'employer.nexacare@remotebpo.test', 'Samira Qureshi', 'employer'),
  ('00000000-0000-4000-a000-000000000013', 'employer.vertex@remotebpo.test', 'Ethan Brooks', 'employer'),
  ('00000000-0000-4000-a000-000000000014', 'employer.brightline@remotebpo.test', 'Nina Castillo', 'employer'),
  ('00000000-0000-4000-a000-000000000021', 'candidate01@remotebpo.test', 'Alex Rivera', 'candidate'),
  ('00000000-0000-4000-a000-000000000022', 'candidate02@remotebpo.test', 'Priya Nair', 'candidate'),
  ('00000000-0000-4000-a000-000000000023', 'candidate03@remotebpo.test', 'Daniel Okafor', 'candidate'),
  ('00000000-0000-4000-a000-000000000024', 'candidate04@remotebpo.test', 'Maria Santos', 'candidate'),
  ('00000000-0000-4000-a000-000000000025', 'candidate05@remotebpo.test', 'Lucía Fernández', 'candidate'),
  ('00000000-0000-4000-a000-000000000026', 'candidate06@remotebpo.test', 'Kwame Mensah', 'candidate'),
  ('00000000-0000-4000-a000-000000000027', 'candidate07@remotebpo.test', 'Ana Popescu', 'candidate'),
  ('00000000-0000-4000-a000-000000000028', 'candidate08@remotebpo.test', 'Joseph Kamau', 'candidate'),
  ('00000000-0000-4000-a000-000000000029', 'candidate09@remotebpo.test', 'Fatima El Idrissi', 'candidate'),
  ('00000000-0000-4000-a000-000000000030', 'candidate10@remotebpo.test', 'Rahul Verma', 'candidate'),
  ('00000000-0000-4000-a000-000000000031', 'candidate11@remotebpo.test', 'Grace Lim', 'candidate'),
  ('00000000-0000-4000-a000-000000000032', 'candidate12@remotebpo.test', 'Tomás Silva', 'candidate')
) as v (id, email, name, role);

-- Signup never grants admin (the trigger made this user a candidate); promote explicitly.
update public.profiles set role = 'admin' where id = '00000000-0000-4000-a000-000000000001' and role <> 'admin';
delete from public.candidate_profiles where user_id = '00000000-0000-4000-a000-000000000001';

-- Companies -----------------------------------------------------------------------

insert into public.companies (
  id, owner_id, name, slug, description, website, industries, size, hq_country, verification_status, verified_at, created_at
)
values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-a000-000000000011', 'Cloudstaff Pro', 'cloudstaff-pro',
   'Global customer experience partner running fully remote support teams for SaaS and e-commerce brands across the US, UK and Australia.',
   'https://cloudstaffpro.example', array['Customer support', 'Customer experience'], '500–1,000 employees', 'PH',
   'verified', now() - interval '60 days', now() - interval '90 days'),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-a000-000000000012', 'NexaCare Solutions', 'nexacare-solutions',
   'Healthcare operations specialist handling claims, billing and patient scheduling for US clinics with HIPAA-trained remote teams.',
   'https://nexacare.example', array['Healthcare operations', 'Finance & accounting'], '200–500 employees', 'US',
   'verified', now() - interval '45 days', now() - interval '80 days'),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-a000-000000000013', 'Vertex Global', 'vertex-global',
   'Technical support and trust & safety outsourcing for software companies, with follow-the-sun remote teams.',
   'https://vertexglobal.example', array['Technical support', 'Trust & safety'], '1,000–5,000 employees', 'GB',
   'verified', now() - interval '30 days', now() - interval '70 days'),
  ('00000000-0000-4000-b000-000000000004', '00000000-0000-4000-a000-000000000014', 'Brightline Outsourcing', 'brightline-outsourcing',
   'Start-up BPO offering virtual assistants and survey calling for small businesses.',
   'https://brightline-outsourcing.example', array['Virtual assistance'], '10–50 employees', 'ZA',
   'pending', null, now() - interval '3 days')
on conflict (id) do nothing;

insert into public.company_verifications (
  id, company_id, documents, submitted_at, status, reviewer_id, decision_reason, risk_signals, reviewed_at
)
values
  ('00000000-0000-4000-b100-000000000001', '00000000-0000-4000-b000-000000000001',
   '[{"path": "00000000-0000-4000-b000-000000000001/business-registration.pdf", "type": "business_registration"}]',
   now() - interval '62 days', 'verified', '00000000-0000-4000-a000-000000000001',
   'Registration matches company domain and website.', '[]', now() - interval '60 days'),
  ('00000000-0000-4000-b100-000000000002', '00000000-0000-4000-b000-000000000002',
   '[{"path": "00000000-0000-4000-b000-000000000002/business-registration.pdf", "type": "business_registration"}]',
   now() - interval '47 days', 'verified', '00000000-0000-4000-a000-000000000001',
   'Registration and tax certificate verified.', '[]', now() - interval '45 days'),
  ('00000000-0000-4000-b100-000000000003', '00000000-0000-4000-b000-000000000003',
   '[{"path": "00000000-0000-4000-b000-000000000003/business-registration.pdf", "type": "business_registration"}]',
   now() - interval '32 days', 'verified', '00000000-0000-4000-a000-000000000001',
   'Companies House record and domain email confirmed.', '[]', now() - interval '30 days'),
  ('00000000-0000-4000-b100-000000000004', '00000000-0000-4000-b000-000000000004',
   '[{"path": "00000000-0000-4000-b000-000000000004/business-registration.pdf", "type": "business_registration"}]',
   now() - interval '2 days', 'pending', null, null,
   '[{"code": "free_email_domain", "detail": "Owner signed up with a free email provider"},
     {"code": "new_account", "detail": "Account created 3 days ago"}]',
   null)
on conflict (id) do nothing;

-- Jobs (41: every process type and work mode, many timezones) -----------------------

with co (key, id, owner) as (
  values
    ('cp', '00000000-0000-4000-b000-000000000001'::uuid, '00000000-0000-4000-a000-000000000011'::uuid),
    ('nc', '00000000-0000-4000-b000-000000000002'::uuid, '00000000-0000-4000-a000-000000000012'::uuid),
    ('vg', '00000000-0000-4000-b000-000000000003'::uuid, '00000000-0000-4000-a000-000000000013'::uuid),
    ('bl', '00000000-0000-4000-b000-000000000004'::uuid, '00000000-0000-4000-a000-000000000014'::uuid)
),
resp (process_type, items) as (
  values
    ('customer_service', array['Resolve customer questions with clarity and empathy', 'Document each interaction accurately in the ticketing system', 'Meet service quality and response-time targets', 'Share recurring customer insights with the product team']),
    ('voice', array['Handle inbound and outbound calls professionally', 'Follow call scripts while adapting to each customer', 'Log call outcomes and follow-ups in the CRM', 'Hit weekly quality and conversion targets']),
    ('non_voice', array['Answer customer emails and chats within SLA', 'Use macros and the knowledge base to keep answers consistent', 'Tag and route tickets that need specialist help', 'Flag recurring issues to your team lead']),
    ('tech_support', array['Troubleshoot account, login and product issues', 'Reproduce bugs and escalate them with clear steps', 'Guide customers through configuration and setup', 'Keep help-center articles up to date']),
    ('data_entry', array['Enter and update records with high accuracy', 'Validate data against source documents', 'Clean duplicates and inconsistent entries', 'Report daily volumes and error rates']),
    ('content_moderation', array['Review user content against community guidelines', 'Escalate harmful or illegal content immediately', 'Keep decision quality above target accuracy', 'Contribute to policy feedback sessions']),
    ('healthcare_bpo', array['Process claims and verify patient eligibility', 'Follow HIPAA privacy procedures at all times', 'Coordinate with clinics on missing information', 'Track denials and resubmissions']),
    ('finance_bpo', array['Process invoices, payments and reconciliations', 'Maintain accurate ledgers in the accounting system', 'Prepare weekly reports for client finance teams', 'Follow internal controls and approval rules']),
    ('other', array['Coordinate daily operations with distributed teams', 'Track performance metrics and share findings', 'Maintain process documentation', 'Support team leads with scheduling and reporting'])
),
j (n, co_key, slug, title, process_type, work_mode, langs, tools, wpm, exp, s_start, s_end, s_label, tz, schedule, smin, smax, status, age) as (
  values
  (1,  'cp', 'customer-support-specialist-cloudstaff-pro', 'Customer Support Specialist', 'customer_service', 'voice', 'en:C1', array['Zendesk', 'Slack', 'Google Workspace', 'Dialpad'], 45, '1_2_years', '09:00', '18:00', 'US hours', 'America/New_York', 'Full-time · Mon–Fri', 900, 1200, 'published', interval '2 hours'),
  (2,  'nc', 'healthcare-claims-associate-nexacare-solutions', 'Healthcare Claims Associate', 'healthcare_bpo', 'non_voice', 'en:B2', array['Salesforce', 'Excel'], 40, 'entry', '08:00', '17:00', 'Day shift', 'Asia/Manila', 'Full-time · Mon–Fri', 750, 980, 'published', interval '6 hours'),
  (3,  'vg', 'technical-support-advisor-vertex-global', 'Technical Support Advisor', 'tech_support', 'voice', 'en:C1', array['Jira', 'Intercom'], 40, '1_2_years', null, null, 'Rotating', 'UTC', 'Full-time · Rotating', 1100, 1450, 'published', interval '1 day'),
  (4,  'cp', 'live-chat-support-agent-cloudstaff-pro', 'Live Chat Support Agent', 'customer_service', 'non_voice', 'en:C1', array['Zendesk', 'Intercom'], 50, 'entry', '13:00', '22:00', 'UK hours', 'Europe/London', 'Full-time · Mon–Fri', 800, 1050, 'published', interval '3 days'),
  (5,  'cp', 'inbound-sales-representative-cloudstaff-pro', 'Inbound Sales Representative', 'voice', 'voice', 'en:C1', array['Salesforce', 'Dialpad'], 35, '1_2_years', '09:00', '18:00', 'US hours', 'America/Chicago', 'Full-time · Mon–Fri', 950, 1400, 'published', interval '4 days'),
  (6,  'cp', 'bilingual-customer-care-spanish-cloudstaff-pro', 'Bilingual Customer Care Agent (Spanish)', 'customer_service', 'voice', 'en:C1,es:native', array['Zendesk', 'Five9'], 40, '1_2_years', '08:00', '17:00', 'US hours', 'America/Los_Angeles', 'Full-time · Mon–Fri', 1000, 1350, 'published', interval '1 day'),
  (7,  'cp', 'email-support-specialist-cloudstaff-pro', 'Email Support Specialist', 'non_voice', 'non_voice', 'en:B2', array['Freshdesk', 'Slack'], 45, 'entry', '22:00', '07:00', 'Night shift', 'Asia/Manila', 'Full-time · Mon–Fri', 650, 850, 'published', interval '6 days'),
  (8,  'cp', 'customer-success-associate-cloudstaff-pro', 'Customer Success Associate', 'customer_service', 'blended', 'en:C1', array['HubSpot', 'Zoom'], 40, '3_plus', '09:00', '18:00', 'EU hours', 'Europe/Berlin', 'Full-time · Mon–Fri', 1300, 1700, 'published', interval '8 days'),
  (9,  'cp', 'customer-support-team-lead-cloudstaff-pro', 'Customer Support Team Lead', 'customer_service', 'blended', 'en:C2', array['Zendesk', 'Looker'], 45, '3_plus', '09:00', '18:00', 'US hours', 'America/New_York', 'Full-time · Mon–Fri', 1500, 2000, 'published', interval '10 days'),
  (10, 'cp', 'weekend-order-support-agent-cloudstaff-pro', 'Weekend Order Support Agent', 'customer_service', 'non_voice', 'en:B2', array['Shopify', 'Gorgias'], 40, 'entry', '10:00', '18:00', 'Weekend shift', 'Australia/Sydney', 'Part-time · Sat–Sun', 500, 700, 'published', interval '12 days'),
  (11, 'cp', 'outbound-retention-specialist-cloudstaff-pro', 'Outbound Retention Specialist', 'voice', 'voice', 'en:C1', array['Salesforce', 'Aircall'], 35, '1_2_years', '12:00', '21:00', 'UK hours', 'Europe/London', 'Full-time · Mon–Fri', 900, 1250, 'paused', interval '15 days'),
  (12, 'cp', 'social-media-support-agent-cloudstaff-pro', 'Social Media Support Agent', 'customer_service', 'non_voice', 'en:C1', array['Sprout Social', 'Zendesk'], 45, 'entry', '07:00', '16:00', 'AU hours', 'Australia/Sydney', 'Full-time · Mon–Fri', 850, 1100, 'closed', interval '25 days'),
  (13, 'cp', 'appointment-setter-cloudstaff-pro', 'Appointment Setter', 'voice', 'voice', 'en:B2', array['HubSpot', 'Dialpad'], 30, 'entry', '09:00', '18:00', 'US hours', 'America/Denver', 'Full-time · Mon–Fri', 700, 950, 'draft', interval '1 day'),
  (14, 'nc', 'medical-billing-specialist-nexacare-solutions', 'Medical Billing Specialist', 'healthcare_bpo', 'non_voice', 'en:C1', array['Kareo', 'Excel'], 45, '1_2_years', '09:00', '18:00', 'US hours', 'America/Chicago', 'Full-time · Mon–Fri', 1000, 1300, 'published', interval '1 day'),
  (15, 'nc', 'patient-scheduling-coordinator-nexacare-solutions', 'Patient Scheduling Coordinator', 'healthcare_bpo', 'voice', 'en:C1', array['Epic', 'RingCentral'], 35, 'entry', '08:00', '17:00', 'US hours', 'America/New_York', 'Full-time · Mon–Fri', 850, 1100, 'published', interval '2 days'),
  (16, 'nc', 'medical-records-data-entry-nexacare-solutions', 'Medical Records Data Entry Clerk', 'data_entry', 'non_voice', 'en:B2', array['Excel', 'Google Sheets'], 55, 'entry', '08:00', '17:00', 'Day shift', 'Asia/Manila', 'Full-time · Mon–Fri', 600, 780, 'published', interval '3 days'),
  (17, 'nc', 'prior-authorization-specialist-nexacare-solutions', 'Prior Authorization Specialist', 'healthcare_bpo', 'blended', 'en:C1', array['Availity', 'Salesforce'], 40, '3_plus', '09:00', '18:00', 'US hours', 'America/Denver', 'Full-time · Mon–Fri', 1200, 1550, 'published', interval '5 days'),
  (18, 'nc', 'insurance-verification-associate-nexacare-solutions', 'Insurance Verification Associate', 'healthcare_bpo', 'voice', 'en:B2', array['Availity', 'Excel'], 35, '1_2_years', '21:00', '06:00', 'Night shift', 'Asia/Manila', 'Full-time · Mon–Fri', 800, 1000, 'published', interval '7 days'),
  (19, 'nc', 'accounts-payable-associate-nexacare-solutions', 'Accounts Payable Associate', 'finance_bpo', 'non_voice', 'en:B2', array['QuickBooks', 'Excel'], 45, '1_2_years', '09:00', '18:00', 'EU hours', 'Europe/Warsaw', 'Full-time · Mon–Fri', 900, 1200, 'published', interval '9 days'),
  (20, 'nc', 'bookkeeping-assistant-nexacare-solutions', 'Bookkeeping Assistant', 'finance_bpo', 'non_voice', 'en:C1', array['Xero', 'QuickBooks'], 40, '1_2_years', '07:00', '16:00', 'AU hours', 'Australia/Melbourne', 'Full-time · Mon–Fri', 950, 1250, 'published', interval '11 days'),
  (21, 'nc', 'collections-agent-nexacare-solutions', 'Collections Agent', 'finance_bpo', 'voice', 'en:C1', array['Salesforce', 'Five9'], 35, 'entry', '10:00', '19:00', 'US hours', 'America/Chicago', 'Full-time · Mon–Fri', 850, 1150, 'published', interval '14 days'),
  (22, 'nc', 'medical-transcription-specialist-nexacare-solutions', 'Medical Transcription Specialist', 'data_entry', 'non_voice', 'en:C2', array['Express Scribe', 'Google Docs'], 60, '1_2_years', null, null, 'Flexible', 'UTC', 'Part-time · Flexible', 700, 950, 'paused', interval '16 days'),
  (23, 'nc', 'clinical-documentation-reviewer-nexacare-solutions', 'Clinical Documentation Reviewer', 'healthcare_bpo', 'non_voice', 'en:C1', array['Epic', 'Excel'], 50, '3_plus', '09:00', '18:00', 'US hours', 'America/New_York', 'Full-time · Mon–Fri', 1250, 1600, 'archived', interval '45 days'),
  (24, 'nc', 'pharmacy-support-agent-nexacare-solutions', 'Pharmacy Support Agent', 'healthcare_bpo', 'voice', 'en:C1', array['Epic', 'RingCentral'], 35, 'entry', '08:00', '17:00', 'US hours', 'America/Phoenix', 'Full-time · Mon–Fri', 850, 1100, 'draft', interval '2 days'),
  (25, 'vg', 'tier-2-technical-support-engineer-vertex-global', 'Tier 2 Technical Support Engineer', 'tech_support', 'blended', 'en:C1', array['Jira', 'Zendesk', 'Confluence'], 40, '3_plus', '09:00', '18:00', 'EU hours', 'Europe/Berlin', 'Full-time · Mon–Fri', 1400, 1850, 'published', interval '1 day'),
  (26, 'vg', 'it-help-desk-analyst-vertex-global', 'IT Help Desk Analyst', 'tech_support', 'voice', 'en:C1', array['ServiceNow', 'Microsoft Teams'], 40, '1_2_years', '06:00', '15:00', 'UK hours', 'Europe/London', 'Full-time · Mon–Fri', 1100, 1400, 'published', interval '2 days'),
  (27, 'vg', 'saas-onboarding-specialist-german-vertex-global', 'SaaS Onboarding Specialist (German)', 'tech_support', 'blended', 'en:C1,de:B2', array['Intercom', 'Zoom'], 40, '1_2_years', '08:00', '17:00', 'EU hours', 'Europe/Berlin', 'Full-time · Mon–Fri', 1300, 1650, 'published', interval '4 days'),
  (28, 'vg', 'content-moderator-vertex-global', 'Content Moderator', 'content_moderation', 'non_voice', 'en:C1', array['Google Sheets', 'Slack'], 45, 'entry', '22:00', '07:00', 'Night shift', 'Asia/Kolkata', 'Full-time · Rotating days', 700, 900, 'published', interval '3 days'),
  (29, 'vg', 'trust-and-safety-analyst-french-vertex-global', 'Trust & Safety Analyst (French)', 'content_moderation', 'non_voice', 'en:C1,fr:B2', array['Jira', 'Looker'], 45, '1_2_years', '14:00', '23:00', 'EU hours', 'Europe/Paris', 'Full-time · Mon–Fri', 1150, 1500, 'published', interval '6 days'),
  (30, 'vg', 'video-content-reviewer-vertex-global', 'Video Content Reviewer', 'content_moderation', 'non_voice', 'en:B2', array['Google Sheets', 'Slack'], 40, 'entry', null, null, 'Rotating', 'UTC', 'Full-time · Rotating', 650, 850, 'published', interval '8 days'),
  (31, 'vg', 'product-data-entry-specialist-vertex-global', 'Product Data Entry Specialist', 'data_entry', 'non_voice', 'en:B2', array['Excel', 'Shopify'], 55, 'entry', '08:00', '17:00', 'Day shift', 'Africa/Nairobi', 'Full-time · Mon–Fri', 550, 750, 'published', interval '10 days'),
  (32, 'vg', 'catalog-data-quality-associate-vertex-global', 'Catalog Data Quality Associate', 'data_entry', 'non_voice', 'en:B2', array['Google Sheets', 'Airtable'], 50, '1_2_years', '09:00', '18:00', 'Day shift', 'Africa/Johannesburg', 'Full-time · Mon–Fri', 700, 900, 'published', interval '13 days'),
  (33, 'vg', 'network-support-technician-vertex-global', 'Network Support Technician', 'tech_support', 'voice', 'en:C1', array['ServiceNow', 'Zendesk'], 40, '3_plus', '18:00', '03:00', 'Evening shift', 'America/New_York', 'Full-time · Mon–Fri', 1250, 1600, 'published', interval '16 days'),
  (34, 'vg', 'escalations-coordinator-vertex-global', 'Escalations Coordinator', 'other', 'blended', 'en:C1', array['Jira', 'Slack'], 45, '3_plus', '09:00', '18:00', 'US hours', 'America/New_York', 'Full-time · Mon–Fri', 1400, 1800, 'published', interval '18 days'),
  (35, 'vg', 'qa-call-auditor-vertex-global', 'QA Call Auditor', 'other', 'non_voice', 'en:C1', array['Playvox', 'Excel'], 45, '1_2_years', '09:00', '18:00', 'Day shift', 'Asia/Manila', 'Full-time · Mon–Fri', 850, 1050, 'published', interval '20 days'),
  (36, 'vg', 'help-desk-chat-agent-vertex-global', 'Help Desk Chat Agent', 'tech_support', 'non_voice', 'en:B2', array['Freshdesk', 'Slack'], 45, 'entry', '16:00', '01:00', 'Evening shift', 'Asia/Manila', 'Full-time · Mon–Fri', 650, 850, 'published', interval '22 days'),
  (37, 'vg', 'workforce-management-analyst-vertex-global', 'Workforce Management Analyst', 'other', 'non_voice', 'en:C1', array['Excel', 'NICE'], 40, '3_plus', '09:00', '18:00', 'UK hours', 'Europe/London', 'Full-time · Mon–Fri', 1300, 1650, 'closed', interval '28 days'),
  (38, 'vg', 'device-troubleshooting-agent-vertex-global', 'Device Troubleshooting Agent', 'tech_support', 'voice', 'en:B2', array['Zendesk', 'TeamViewer'], 35, 'entry', '07:00', '16:00', 'Day shift', 'Africa/Cairo', 'Full-time · Mon–Fri', 600, 800, 'paused', interval '19 days'),
  (39, 'bl', 'virtual-assistant-admin-support-brightline-outsourcing', 'Virtual Assistant (Admin Support)', 'other', 'non_voice', 'en:B2', array['Google Workspace', 'Trello'], 40, 'entry', '08:00', '17:00', 'Day shift', 'Africa/Johannesburg', 'Full-time · Mon–Fri', 500, 700, 'draft', interval '2 days'),
  (40, 'bl', 'chat-moderator-brightline-outsourcing', 'Chat Moderator', 'content_moderation', 'non_voice', 'en:B2', array['Discord', 'Google Sheets'], 40, 'entry', '18:00', '02:00', 'Evening shift', 'Africa/Johannesburg', 'Part-time · Mon–Fri', 400, 550, 'draft', interval '2 days'),
  (41, 'bl', 'outbound-survey-caller-brightline-outsourcing', 'Outbound Survey Caller', 'voice', 'voice', 'en:B2', array['Aircall'], 30, 'entry', '09:00', '17:00', 'US hours', 'America/New_York', 'Part-time · Mon–Fri', 450, 650, 'draft', interval '1 day')
)
insert into public.jobs (
  id, company_id, created_by, title, slug, process_type, work_mode, required_languages, tools, min_typing_wpm,
  experience_level, shift_start, shift_end, shift_label, timezone, schedule_type, salary_min, salary_max, currency,
  workspace_requirements, description, responsibilities, requirements, benefits, screening_questions,
  status, published_at, created_at
)
select
  pg_temp.seed_uuid('job:' || j.slug),
  co.id,
  co.owner,
  j.title,
  j.slug,
  j.process_type::public.process_type,
  j.work_mode::public.work_mode,
  pg_temp.req_langs(j.langs),
  j.tools,
  j.wpm,
  j.exp::public.experience_level,
  j.s_start::time,
  j.s_end::time,
  j.s_label,
  j.tz,
  j.schedule,
  j.smin,
  j.smax,
  'USD',
  case when j.work_mode in ('voice', 'blended')
    then '{"quietSpace": true, "minMbps": 25, "headset": true, "webcam": false, "powerBackupHours": 2}'::jsonb
    else '{"quietSpace": true, "minMbps": 15, "headset": false, "webcam": false, "powerBackupHours": 2}'::jsonb
  end,
  case when j.n = 1
    then 'Join Cloudstaff Pro’s fully remote customer experience team. You’ll help customers solve account and product questions across phone, email, and live chat while working with a supportive global team.'
    else format(
      'Join the fully remote %s team as a %s. You’ll work %s (%s) with a supportive distributed team, using %s every day. Training is paid and you will have a dedicated team lead from day one.',
      (select c.name from public.companies c where c.id = co.id), j.title, lower(j.s_label), j.tz, array_to_string(j.tools, ' and ')
    )
  end,
  case when j.n = 1
    then array['Resolve customer questions with clarity and empathy', 'Document each interaction accurately in Zendesk', 'Meet service quality and response-time targets', 'Share recurring customer insights with the product team']
    else (select r.items from resp r where r.process_type = j.process_type)
  end,
  array[
    'Written and spoken ' || pg_temp.lang_label(j.langs),
    format('Typing speed of %s WPM or more', j.wpm),
    case j.exp when 'entry' then 'No prior BPO experience required' when '1_2_years' then '1+ year of BPO experience' else '3+ years of BPO experience' end,
    format('Comfortable with %s', array_to_string(j.tools, ', '))
  ],
  array['Paid training', 'Equipment stipend', 'Paid time off', 'Performance bonus'],
  case when j.n % 3 = 0
    then '[{"question": "Describe a time you turned around an unhappy customer.", "required": true}]'::jsonb
    else '[{"question": "When could you start?", "required": true}, {"question": "Do you have a backup internet connection?", "required": false}]'::jsonb
  end,
  j.status::public.job_status,
  case when j.status <> 'draft' then now() - j.age end,
  now() - j.age - interval '1 day'
from j
join co on co.key = j.co_key
on conflict (id) do nothing;

-- Archived job: its deadline passed (the daily worker archives such jobs).
update public.jobs
set expires_at = published_at + interval '30 days'
where slug = 'clinical-documentation-reviewer-nexacare-solutions' and expires_at is null;

-- Candidates ----------------------------------------------------------------------

update public.candidate_profiles cp
set headline = v.headline,
    location_country = v.country,
    location_city = v.city,
    timezone = v.tz,
    phone = v.phone,
    languages = pg_temp.langs(v.langs),
    skills = v.skills,
    tools = v.tools,
    process_experience = v.experience::jsonb,
    education = v.education::jsonb,
    resume_path = case when v.has_resume then v.id || '/resume.pdf' end,
    workspace = v.workspace::jsonb,
    availability = case when v.av_len > 0 then pg_temp.avail(v.av_start, v.av_len, v.av_days) else '{}'::jsonb end,
    preferred_shift = v.pref_shift,
    salary_expectation_min = v.salary_min,
    best_typing_wpm = v.wpm,
    best_typing_accuracy = v.accuracy,
    open_to_work = true
from (values
  ('00000000-0000-4000-a000-000000000021', 'Customer support specialist · 2 years in SaaS support', 'PH', 'Manila', 'Asia/Manila', '+63 900 000 0021',
   'en:C1,tl:native', array['Customer empathy', 'De-escalation', 'Ticket triage'], array['Zendesk', 'Slack', 'Salesforce'],
   '[{"processType": "customer_service", "years": 2}, {"processType": "voice", "years": 1}]',
   '[{"institution": "University of Santo Tomas", "qualification": "BS Communication", "endYear": 2021}]', true,
   '{"quietSpace": true, "internetMbps": 50, "headset": true, "webcam": true, "powerBackupHours": 4}',
   21, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'US hours', 850, null, null),
  ('00000000-0000-4000-a000-000000000022', 'Tier 2 technical support · ITIL certified', 'IN', 'Bengaluru', 'Asia/Kolkata', '+91 90000 00022',
   'en:C1,hi:native', array['Troubleshooting', 'Networking basics', 'Bug reporting'], array['Jira', 'ServiceNow', 'Zendesk'],
   '[{"processType": "tech_support", "years": 3}]',
   '[{"institution": "Visvesvaraya Technological University", "qualification": "BE Computer Science", "endYear": 2019}]', true,
   '{"quietSpace": true, "internetMbps": 100, "headset": true, "webcam": true, "powerBackupHours": 6}',
   12, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'EU hours', 1300, 58, 96.0),
  ('00000000-0000-4000-a000-000000000023', 'Accounts payable and collections associate', 'NG', 'Lagos', 'Africa/Lagos', '+234 800 000 0023',
   'en:C2,yo:native', array['Reconciliation', 'Collections calls'], array['Salesforce', 'Excel', 'QuickBooks'],
   '[{"processType": "finance_bpo", "years": 2}]',
   '[{"institution": "University of Lagos", "qualification": "BSc Accounting", "endYear": 2020}]', true,
   '{"quietSpace": true, "internetMbps": 30, "headset": true, "webcam": false, "powerBackupHours": 8}',
   9, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'EU hours', 900, 55, 95.2),
  ('00000000-0000-4000-a000-000000000024', 'Medical billing associate · HIPAA trained', 'PH', 'Cebu City', 'Asia/Manila', '+63 900 000 0024',
   'en:B2,tl:native', array['Claims processing', 'Medical terminology'], array['Kareo', 'Excel'],
   '[{"processType": "healthcare_bpo", "years": 1}]',
   '[{"institution": "Cebu Doctors’ University", "qualification": "BS Nursing", "endYear": 2022}]', true,
   '{"quietSpace": true, "internetMbps": 25, "headset": true, "webcam": true, "powerBackupHours": 2}',
   8, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'Day shift', 700, 48, 94.0),
  ('00000000-0000-4000-a000-000000000025', 'Bilingual customer care agent (Spanish/English)', 'CO', 'Bogotá', 'America/Bogota', '+57 300 000 0025',
   'es:native,en:C1', array['Bilingual support', 'Retention'], array['Zendesk', 'Five9'],
   '[{"processType": "customer_service", "years": 3}]',
   '[{"institution": "Universidad Nacional de Colombia", "qualification": "BA Modern Languages", "endYear": 2018}]', true,
   '{"quietSpace": true, "internetMbps": 60, "headset": true, "webcam": true, "powerBackupHours": 3}',
   8, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'US hours', 1000, 52, 96.8),
  ('00000000-0000-4000-a000-000000000026', 'Content moderator · policy enforcement', 'GH', 'Accra', 'Africa/Accra', '+233 20 000 0026',
   'en:C1', array['Policy enforcement', 'Attention to detail'], array['Google Sheets', 'Slack'],
   '[{"processType": "content_moderation", "years": 1}]',
   '[{"institution": "University of Ghana", "qualification": "BA Psychology", "endYear": 2022}]', true,
   '{"quietSpace": true, "internetMbps": 40, "headset": false, "webcam": true, "powerBackupHours": 5}',
   22, 9, array['mon', 'tue', 'wed', 'thu', 'fri', 'sat'], 'Night shift', 650, 60, 98.1),
  ('00000000-0000-4000-a000-000000000027', 'SaaS onboarding specialist · English and German', 'RO', 'Bucharest', 'Europe/Bucharest', '+40 700 000 027',
   'ro:native,en:C1,de:B2', array['Customer onboarding', 'Product demos'], array['Intercom', 'Zoom', 'HubSpot'],
   '[{"processType": "tech_support", "years": 2}, {"processType": "customer_service", "years": 1}]',
   '[{"institution": "University of Bucharest", "qualification": "BA Foreign Languages", "endYear": 2019}]', true,
   '{"quietSpace": true, "internetMbps": 300, "headset": true, "webcam": true, "powerBackupHours": 2}',
   9, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'EU hours', 1300, 65, 97.9),
  ('00000000-0000-4000-a000-000000000028', 'Data entry specialist · 70+ WPM', 'KE', 'Nairobi', 'Africa/Nairobi', '+254 700 000 028',
   'en:C1,sw:native', array['Data validation', 'Spreadsheet cleanup'], array['Excel', 'Shopify', 'Airtable'],
   '[{"processType": "data_entry", "years": 2}]',
   '[{"institution": "Kenyatta University", "qualification": "Diploma in Business IT", "endYear": 2021}]', true,
   '{"quietSpace": true, "internetMbps": 20, "headset": false, "webcam": false, "powerBackupHours": 3}',
   8, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'Day shift', 600, 72, 98.6),
  ('00000000-0000-4000-a000-000000000029', 'Customer service agent · French, Arabic and English', 'MA', 'Casablanca', 'Africa/Casablanca', null,
   'fr:native,ar:native,en:B2', array['Multilingual support'], array['Zendesk', 'Slack'],
   '[{"processType": "customer_service", "years": 1}]',
   '[]', false,
   '{}',
   10, 8, array['mon', 'tue', 'wed', 'thu', 'fri'], 'EU hours', 700, null, null),
  ('00000000-0000-4000-a000-000000000030', 'Entry-level data entry clerk', 'IN', 'Pune', 'Asia/Kolkata', null,
   'en:B2,hi:native', array[]::text[], array['Excel'],
   '[]',
   '[]', false,
   '{}',
   0, 0, array[]::text[], null, 500, null, null),
  ('00000000-0000-4000-a000-000000000031', 'Bookkeeper · Xero and QuickBooks certified', 'MY', 'Kuala Lumpur', 'Asia/Kuala_Lumpur', '+60 10 000 0031',
   'en:C1,ms:native', array['Bookkeeping', 'Month-end close'], array['Xero', 'QuickBooks', 'Excel'],
   '[{"processType": "finance_bpo", "years": 3}]',
   '[{"institution": "Universiti Malaya", "qualification": "BAcc", "endYear": 2018}]', true,
   '{"quietSpace": true, "internetMbps": 100, "headset": true, "webcam": true, "powerBackupHours": 4}',
   5, 9, array['mon', 'tue', 'wed', 'thu', 'fri'], 'AU hours', 1100, 57, 99.0),
  ('00000000-0000-4000-a000-000000000032', 'Help desk agent getting started in remote BPO', null, null, null, null,
   'pt:native', array[]::text[], array[]::text[],
   '[]',
   '[]', false,
   '{}',
   0, 0, array[]::text[], null, null, null, null)
) as v (id, headline, country, city, tz, phone, langs, skills, tools, experience, education, has_resume, workspace,
        av_start, av_len, av_days, pref_shift, salary_min, wpm, accuracy)
where cp.user_id = v.id::uuid;

-- Typing texts and attempts ----------------------------------------------------------

insert into public.typing_texts (id, text, difficulty, language)
values
  (pg_temp.seed_uuid('typing:1'), 'Thank you for contacting our support team. I understand how frustrating it is when an order arrives late, and I am happy to help. I have checked your tracking details and the parcel is now with the local courier. You should receive it within two business days.', 'easy', 'en'),
  (pg_temp.seed_uuid('typing:2'), 'Before we continue, could you please confirm the email address on your account and the last four digits of the card used for the purchase? This helps us protect your information. Once verified, I will review the refund request and share the next steps with you.', 'easy', 'en'),
  (pg_temp.seed_uuid('typing:3'), 'Our records show that the claim was submitted on March 4 with procedure code 99213. The payer requested additional documentation, including the referring physician''s notes and the signed authorization form. Please upload both files so we can resubmit the claim within the filing window.', 'medium', 'en'),
  (pg_temp.seed_uuid('typing:4'), 'To reset the router, hold the small button on the back for ten seconds until the lights flash. Wait two minutes, then reconnect using the network name printed on the label. If the connection still drops, open the admin page at 192.168.0.1 and check the firmware version.', 'medium', 'en'),
  (pg_temp.seed_uuid('typing:5'), 'Escalation summary: the customer reported intermittent 502 errors after the 14:30 UTC deployment. Logs show timeouts between the API gateway and the billing service. Engineering rolled back release 4.18.2 at 15:05; error rates returned to baseline. Follow-up: add a health check and alert on p95 latency.', 'hard', 'en'),
  (pg_temp.seed_uuid('typing:6'), 'Please review the attached reconciliation for accounts receivable. Three invoices (INV-20431, INV-20447 and INV-20502) remain unmatched because the remittance advice lists a different purchase-order number. Confirm the correct PO with the client, update the ledger, and note any variance above $25.', 'hard', 'en')
on conflict (id) do nothing;

insert into public.typing_attempts (id, user_id, text_id, nonce, started_at, submitted_at, wpm, accuracy, valid)
select pg_temp.seed_uuid('attempt:' || cp.user_id), cp.user_id,
       pg_temp.seed_uuid('typing:' || (1 + (abs(hashtext(cp.user_id::text)) % 6))),
       md5('nonce:' || cp.user_id), now() - interval '5 days', now() - interval '5 days' + interval '2 minutes',
       cp.best_typing_wpm, cp.best_typing_accuracy, true
from public.candidate_profiles cp
where cp.best_typing_wpm is not null
on conflict (id) do nothing;

-- Applications in every status, walked through the real state machine ---------------
-- (status triggers write the history and create the conversation).

do $$
declare
  r record;
  v_app uuid;
  v_owner uuid;
  v_step text;
begin
  for r in
    select * from (values
      ('21', 'customer-support-specialist-cloudstaff-pro', 'under_review', 2),
      ('21', 'healthcare-claims-associate-nexacare-solutions', 'under_review,assessment', 4),
      ('21', 'technical-support-advisor-vertex-global', 'under_review,assessment,interview', 1),
      ('22', 'tier-2-technical-support-engineer-vertex-global', 'under_review,assessment,interview,offer', 1),
      ('22', 'it-help-desk-analyst-vertex-global', 'under_review,assessment,interview,withdrawn', 2),
      ('23', 'accounts-payable-associate-nexacare-solutions', '', 3),
      ('23', 'collections-agent-nexacare-solutions', 'under_review,rejected', 10),
      ('24', 'medical-billing-specialist-nexacare-solutions', 'withdrawn', 1),
      ('24', 'medical-records-data-entry-nexacare-solutions', 'under_review', 3),
      ('25', 'bilingual-customer-care-spanish-cloudstaff-pro', 'under_review,assessment,interview', 1),
      ('25', 'customer-support-specialist-cloudstaff-pro', '', 0),
      ('26', 'content-moderator-vertex-global', 'under_review,assessment,interview,offer,hired', 3),
      ('26', 'video-content-reviewer-vertex-global', 'under_review,assessment,rejected', 7),
      ('27', 'saas-onboarding-specialist-german-vertex-global', 'under_review,assessment,interview,offer,hired', 4),
      ('27', 'trust-and-safety-analyst-french-vertex-global', 'under_review', 5),
      ('28', 'product-data-entry-specialist-vertex-global', 'under_review,assessment,interview,offer', 9),
      ('28', 'medical-records-data-entry-nexacare-solutions', '', 2),
      ('29', 'live-chat-support-agent-cloudstaff-pro', '', 2),
      ('30', 'product-data-entry-specialist-vertex-global', 'rejected', 8),
      ('31', 'bookkeeping-assistant-nexacare-solutions', 'under_review,assessment,interview', 10),
      ('31', 'accounts-payable-associate-nexacare-solutions', 'under_review,assessment,interview,offer,hired', 8),
      ('32', 'help-desk-chat-agent-vertex-global', '', 1),
      ('21', 'social-media-support-agent-cloudstaff-pro', 'under_review,assessment,rejected', 20)
    ) as t (cand, job_slug, path, age_days)
  loop
    -- Already seeded: its history exists, nothing to replay. (Checked explicitly because the
    -- duplicate-application trigger raises before ON CONFLICT could skip the row.)
    continue when exists (
      select 1 from public.applications a where a.id = pg_temp.seed_uuid('app:' || r.cand || ':' || r.job_slug)
    );

    insert into public.applications (id, job_id, candidate_id, profile_snapshot, typing_snapshot, answers, compatibility_score, applied_at)
    select pg_temp.seed_uuid('app:' || r.cand || ':' || r.job_slug), j.id, ('00000000-0000-4000-a000-0000000000' || r.cand)::uuid,
           jsonb_build_object(
             'headline', cp.headline, 'languages', cp.languages, 'tools', cp.tools,
             'timezone', cp.timezone, 'workspace', cp.workspace, 'completeness', cp.completeness
           ),
           case when cp.best_typing_wpm is not null
             then jsonb_build_object('wpm', cp.best_typing_wpm, 'accuracy', cp.best_typing_accuracy) end,
           jsonb_build_array(jsonb_build_object(
             'question', j.screening_questions->0->>'question',
             'answer', case when j.screening_questions->0->>'question' = 'When could you start?'
               then 'I can start within two weeks.'
               else 'A customer’s refund was stuck for a week; I owned the follow-up daily until it cleared, and they renewed.'
             end
           )),
           null,
           now() - make_interval(days => r.age_days) - interval '3 hours'
    from public.jobs j
    join public.candidate_profiles cp on cp.user_id = ('00000000-0000-4000-a000-0000000000' || r.cand)::uuid
    where j.slug = r.job_slug
    returning id into v_app;

    update public.applications a set resume_snapshot_path = cp.resume_path
    from public.candidate_profiles cp
    where a.id = v_app and cp.user_id = a.candidate_id;

    select c.owner_id into v_owner
    from public.jobs j join public.companies c on c.id = j.company_id
    where j.slug = r.job_slug;

    foreach v_step in array coalesce(string_to_array(nullif(r.path, ''), ','), '{}'::text[])
    loop
      perform set_config(
        'app.actor_id',
        case when v_step = 'withdrawn' then '00000000-0000-4000-a000-0000000000' || r.cand else v_owner::text end,
        true
      );
      update public.applications set status = v_step::public.application_status where id = v_app;
    end loop;

  end loop;
  perform set_config('app.actor_id', '', true);
end;
$$;

-- Employer notes (hiring team only) ----------------------------------------------------

insert into public.employer_notes (id, application_id, author_id, body)
values
  (pg_temp.seed_uuid('note:1'), pg_temp.seed_uuid('app:21:customer-support-specialist-cloudstaff-pro'), '00000000-0000-4000-a000-000000000011',
   'Strong written English and SaaS ticketing experience. Schedule the assessment this week.'),
  (pg_temp.seed_uuid('note:2'), pg_temp.seed_uuid('app:21:technical-support-advisor-vertex-global'), '00000000-0000-4000-a000-000000000013',
   'Good troubleshooting answers in the screening call. Check availability for rotating shifts.'),
  (pg_temp.seed_uuid('note:3'), pg_temp.seed_uuid('app:22:tier-2-technical-support-engineer-vertex-global'), '00000000-0000-4000-a000-000000000013',
   'Offer sent at the top of the band. Awaiting signed contract.'),
  (pg_temp.seed_uuid('note:4'), pg_temp.seed_uuid('app:23:collections-agent-nexacare-solutions'), '00000000-0000-4000-a000-000000000012',
   'Not enough outbound collections experience for this role; keep for finance openings.')
on conflict (id) do nothing;

-- Messages (conversations were created by the application trigger) ---------------------

insert into public.messages (id, conversation_id, sender_id, body, read_at, created_at)
select pg_temp.seed_uuid('msg:' || m.n), c.id, m.sender::uuid, m.body,
       case when m.read then now() - make_interval(hours => m.hours_ago) + interval '10 minutes' end,
       now() - make_interval(hours => m.hours_ago)
from (values
  (1, '21:customer-support-specialist-cloudstaff-pro', '00000000-0000-4000-a000-000000000011', 'Hi Alex, thanks for applying! We are reviewing your profile and will be in touch about the assessment.', 30, true),
  (2, '21:customer-support-specialist-cloudstaff-pro', '00000000-0000-4000-a000-000000000021', 'Thank you! I am available for the assessment any weekday morning Manila time.', 28, false),
  (3, '21:technical-support-advisor-vertex-global', '00000000-0000-4000-a000-000000000013', 'Your interview is confirmed. You will receive a calendar invite with the video link.', 20, true),
  (4, '21:technical-support-advisor-vertex-global', '00000000-0000-4000-a000-000000000021', 'Great, I have accepted the invite. Is there anything I should prepare?', 18, true),
  (5, '21:technical-support-advisor-vertex-global', '00000000-0000-4000-a000-000000000013', 'Please be ready to walk through a recent troubleshooting case you handled.', 17, false),
  (6, '22:tier-2-technical-support-engineer-vertex-global', '00000000-0000-4000-a000-000000000013', 'We are happy to extend an offer. The contract is in your inbox.', 26, true),
  (7, '25:bilingual-customer-care-spanish-cloudstaff-pro', '00000000-0000-4000-a000-000000000011', 'Hola Lucía, can you join a 30-minute interview on Thursday at 10:00 Bogotá time?', 12, false),
  (8, '26:content-moderator-vertex-global', '00000000-0000-4000-a000-000000000026', 'Thank you for the offer, I have signed and returned the contract.', 70, true),
  (9, '31:bookkeeping-assistant-nexacare-solutions', '00000000-0000-4000-a000-000000000012', 'Hi Grace, we would like to schedule your interview. Which times work for you next week?', 50, true),
  (10, '31:bookkeeping-assistant-nexacare-solutions', '00000000-0000-4000-a000-000000000031', 'Tuesday or Wednesday between 9:00 and 12:00 Kuala Lumpur time works well.', 48, false)
) as m (n, app_key, sender, body, hours_ago, read)
join public.conversations c on c.application_id = pg_temp.seed_uuid('app:' || m.app_key)
on conflict (id) do nothing;

-- Reviews (only applications that reached interview or later) ----------------------------

insert into public.reviews (id, company_id, candidate_id, application_id, payment_reliability, training, management, comment, status)
select pg_temp.seed_uuid('review:' || v.app_key), j.company_id, a.candidate_id, a.id, v.pay, v.training, v.mgmt, v.comment, v.status::public.review_status
from (values
  ('26:content-moderator-vertex-global', 5, 4, 5, 'Clear policies, paid training and wellness breaks. Salary always on time.', 'published'),
  ('27:saas-onboarding-specialist-german-vertex-global', 5, 5, 4, 'Great onboarding and supportive leads. Equipment stipend arrived before day one.', 'published'),
  ('22:tier-2-technical-support-engineer-vertex-global', 4, 5, 4, 'Transparent interview process and fast feedback after each stage.', 'published'),
  ('21:technical-support-advisor-vertex-global', 4, 4, 5, 'Interviewers were respectful and explained the rotating schedule clearly.', 'published'),
  ('31:accounts-payable-associate-nexacare-solutions', 5, 4, 4, 'Payments are reliable and the finance team is well organised.', 'published'),
  ('31:bookkeeping-assistant-nexacare-solutions', 4, 4, 4, 'Smooth process so far; recruiters answer within a day.', 'published'),
  ('25:bilingual-customer-care-spanish-cloudstaff-pro', 5, 5, 5, 'Friendly recruiters and a clear explanation of the schedule and pay.', 'published'),
  ('28:product-data-entry-specialist-vertex-global', 2, 3, 2, 'Contains personal contact details of a recruiter.', 'hidden')
) as v (app_key, pay, training, mgmt, comment, status)
join public.applications a on a.id = pg_temp.seed_uuid('app:' || v.app_key)
join public.jobs j on j.id = a.job_id
on conflict (id) do nothing;

-- Reports (every status) ------------------------------------------------------------------

insert into public.reports (id, reporter_id, target_type, target_id, reason, details, status, resolved_by, resolution_note, created_at)
values
  (pg_temp.seed_uuid('report:1'), '00000000-0000-4000-a000-000000000029', 'company', '00000000-0000-4000-b000-000000000004', 'fake_company',
   'The website listed for this company does not load and the recruiter asked to move to WhatsApp.', 'open', null, null, now() - interval '5 hours'),
  (pg_temp.seed_uuid('report:2'), '00000000-0000-4000-a000-000000000028', 'job', pg_temp.seed_uuid('job:qa-call-auditor-vertex-global'), 'misleading_pay',
   'Salary in the interview was lower than the posted range.', 'in_review', null, null, now() - interval '20 hours'),
  (pg_temp.seed_uuid('report:3'), '00000000-0000-4000-a000-000000000013', 'review', pg_temp.seed_uuid('review:28:product-data-entry-specialist-vertex-global'), 'harassment',
   'Review shares a recruiter''s personal phone number.', 'resolved', '00000000-0000-4000-a000-000000000001',
   'Review hidden: contained personal contact details.', now() - interval '3 days'),
  (pg_temp.seed_uuid('report:4'), '00000000-0000-4000-a000-000000000030', 'job', pg_temp.seed_uuid('job:help-desk-chat-agent-vertex-global'), 'asks_for_payment',
   'I thought the equipment stipend meant I had to pay for equipment.', 'dismissed', '00000000-0000-4000-a000-000000000001',
   'No fee requested; the stipend is paid to the candidate.', now() - interval '6 days')
on conflict (id) do nothing;

-- Notifications and preferences ----------------------------------------------------------

insert into public.notifications (id, user_id, type, payload, read_at, created_at)
values
  (pg_temp.seed_uuid('notif:1'), '00000000-0000-4000-a000-000000000021', 'status_change',
   jsonb_build_object('application_id', pg_temp.seed_uuid('app:21:technical-support-advisor-vertex-global'), 'job_title', 'Technical Support Advisor', 'company', 'Vertex Global', 'status', 'interview'),
   null, now() - interval '20 hours'),
  (pg_temp.seed_uuid('notif:2'), '00000000-0000-4000-a000-000000000021', 'new_message',
   jsonb_build_object('conversation_application_id', pg_temp.seed_uuid('app:21:technical-support-advisor-vertex-global'), 'from', 'Vertex Global'),
   null, now() - interval '17 hours'),
  (pg_temp.seed_uuid('notif:3'), '00000000-0000-4000-a000-000000000021', 'status_change',
   jsonb_build_object('application_id', pg_temp.seed_uuid('app:21:customer-support-specialist-cloudstaff-pro'), 'job_title', 'Customer Support Specialist', 'company', 'Cloudstaff Pro', 'status', 'under_review'),
   now() - interval '1 day', now() - interval '2 days'),
  (pg_temp.seed_uuid('notif:4'), '00000000-0000-4000-a000-000000000011', 'new_application',
   jsonb_build_object('application_id', pg_temp.seed_uuid('app:25:customer-support-specialist-cloudstaff-pro'), 'job_title', 'Customer Support Specialist', 'candidate', 'Lucía Fernández'),
   null, now() - interval '3 hours'),
  (pg_temp.seed_uuid('notif:5'), '00000000-0000-4000-a000-000000000013', 'verification_decision',
   jsonb_build_object('company_id', '00000000-0000-4000-b000-000000000003', 'decision', 'verified'),
   now() - interval '29 days', now() - interval '30 days'),
  (pg_temp.seed_uuid('notif:6'), '00000000-0000-4000-a000-000000000013', 'report_resolved',
   jsonb_build_object('report_id', pg_temp.seed_uuid('report:3'), 'resolution', 'resolved'),
   null, now() - interval '2 days')
on conflict (id) do nothing;

insert into public.notification_preferences (user_id, event_type, in_app, email)
values
  ('00000000-0000-4000-a000-000000000021', 'job_alert', true, false),
  ('00000000-0000-4000-a000-000000000021', 'new_message', true, true),
  ('00000000-0000-4000-a000-000000000011', 'new_application', true, false)
on conflict (user_id, event_type) do nothing;

-- Saved jobs and searches --------------------------------------------------------------

insert into public.saved_jobs (user_id, job_id)
select v.user_id::uuid, pg_temp.seed_uuid('job:' || v.slug)
from (values
  ('00000000-0000-4000-a000-000000000021', 'customer-success-associate-cloudstaff-pro'),
  ('00000000-0000-4000-a000-000000000021', 'inbound-sales-representative-cloudstaff-pro'),
  ('00000000-0000-4000-a000-000000000021', 'live-chat-support-agent-cloudstaff-pro'),
  ('00000000-0000-4000-a000-000000000025', 'customer-support-team-lead-cloudstaff-pro'),
  ('00000000-0000-4000-a000-000000000028', 'catalog-data-quality-associate-vertex-global')
) as v (user_id, slug)
on conflict (user_id, job_id) do nothing;

insert into public.saved_searches (id, user_id, name, filters, alert_frequency)
values
  (pg_temp.seed_uuid('search:1'), '00000000-0000-4000-a000-000000000021', 'Voice support in US hours',
   '{"process": "customer_service", "mode": "voice"}', 'daily'),
  (pg_temp.seed_uuid('search:2'), '00000000-0000-4000-a000-000000000028', 'Data entry roles',
   '{"process": "data_entry", "salaryMin": 600}', 'weekly')
on conflict (id) do nothing;

-- Audit log: verification decisions ------------------------------------------------------

insert into public.audit_log (id, actor_id, action, target_type, target_id, metadata, created_at)
select pg_temp.seed_uuid('audit:verify:' || v.company_id), '00000000-0000-4000-a000-000000000001',
       'company.verification.approved', 'company', v.company_id::uuid,
       jsonb_build_object(
         'verification_id', v.verification_id,
         'evidence', jsonb_build_array(v.company_id || '/business-registration.pdf'),
         'decision_reason', v.reason
       ),
       now() - make_interval(days => v.days_ago)
from (values
  ('00000000-0000-4000-b000-000000000001', '00000000-0000-4000-b100-000000000001', 'Registration matches company domain and website.', 60),
  ('00000000-0000-4000-b000-000000000002', '00000000-0000-4000-b100-000000000002', 'Registration and tax certificate verified.', 45),
  ('00000000-0000-4000-b000-000000000003', '00000000-0000-4000-b100-000000000003', 'Companies House record and domain email confirmed.', 30)
) as v (company_id, verification_id, reason, days_ago)
on conflict (id) do nothing;
