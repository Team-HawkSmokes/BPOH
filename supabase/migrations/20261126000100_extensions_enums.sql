-- RemoteBPO Hub: extensions and enum types (BUILD_SPEC §6).
-- Enum labels are mirrored by packages/shared/src/enums.ts (a shared test guards against drift).

create extension if not exists pgcrypto with schema extensions;

create type public.user_role as enum ('candidate', 'employer', 'admin');
create type public.account_status as enum ('active', 'suspended', 'pending_deletion');
create type public.process_type as enum (
  'voice', 'non_voice', 'tech_support', 'data_entry', 'content_moderation',
  'healthcare_bpo', 'finance_bpo', 'customer_service', 'other'
);
create type public.work_mode as enum ('voice', 'non_voice', 'blended');
create type public.job_status as enum ('draft', 'published', 'paused', 'closed', 'archived');
create type public.application_status as enum (
  'applied', 'under_review', 'assessment', 'interview', 'offer', 'hired', 'rejected', 'withdrawn'
);
create type public.verification_status as enum ('unverified', 'pending', 'verified', 'rejected');
create type public.report_status as enum ('open', 'in_review', 'resolved', 'dismissed');
create type public.proficiency as enum ('A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native');
create type public.experience_level as enum ('entry', '1_2_years', '3_plus');
create type public.member_role as enum ('owner', 'recruiter', 'viewer');
create type public.alert_frequency as enum ('instant', 'daily', 'weekly', 'off');
create type public.review_status as enum ('published', 'hidden', 'removed');
create type public.report_target_type as enum ('job', 'company', 'user', 'review', 'message');
create type public.data_request_type as enum ('export', 'delete');
create type public.data_request_status as enum ('pending', 'processing', 'completed', 'failed');
