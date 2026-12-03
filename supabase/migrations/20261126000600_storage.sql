-- RemoteBPO Hub: private storage buckets and object policies (BUILD_SPEC §6).
-- All buckets are private (files are served through short-lived signed URLs), limited to 5 MB,
-- with a MIME allow-list. The API also checks extension and magic bytes before issuing upload URLs.
--
-- Object path conventions (first folder decides ownership):
--   resumes/{user_id}/{random}.{ext}
--   avatars_logos/users/{user_id}/{random}.{ext}
--   avatars_logos/companies/{company_id}/{random}.{ext}
--   verification_docs/{company_id}/{random}.{ext}
--   message_attachments/{conversation_id}/{random}.{ext}
--   exports/{user_id}/{random}.{json|zip}            (written by the worker only)

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('resumes', 'resumes', false, 5242880, array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]),
  ('avatars_logos', 'avatars_logos', false, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('verification_docs', 'verification_docs', false, 5242880, array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]),
  ('message_attachments', 'message_attachments', false, 5242880, array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png',
    'image/jpeg',
    'image/webp'
  ]),
  ('exports', 'exports', false, 5242880, array['application/json', 'application/zip'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- resumes: the candidate's own folder ----------------------------------------------

create policy resumes_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy resumes_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy resumes_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy resumes_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'resumes' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- avatars_logos: own avatar folder, or a company folder for owners/recruiters ---------

create function public.can_manage_company_files(p_company_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.companies c
    where c.id::text = p_company_id
      and public.is_company_member(c.id, array['owner', 'recruiter']::public.member_role[])
  );
$$;

create function public.can_access_conversation_files(p_conversation_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversations c
    where c.id::text = p_conversation_id and public.is_conversation_party(c.id)
  );
$$;

create policy avatars_logos_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'avatars_logos' and (
      ((storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text)
      or ((storage.foldername(name))[1] = 'companies' and public.can_manage_company_files((storage.foldername(name))[2]))
    )
  );
create policy avatars_logos_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars_logos' and (
      ((storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text)
      or ((storage.foldername(name))[1] = 'companies' and public.can_manage_company_files((storage.foldername(name))[2]))
    )
  );
create policy avatars_logos_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars_logos' and (
      ((storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text)
      or ((storage.foldername(name))[1] = 'companies' and public.can_manage_company_files((storage.foldername(name))[2]))
    )
  );
create policy avatars_logos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars_logos' and (
      ((storage.foldername(name))[1] = 'users' and (storage.foldername(name))[2] = (select auth.uid())::text)
      or ((storage.foldername(name))[1] = 'companies' and public.can_manage_company_files((storage.foldername(name))[2]))
    )
  );

-- verification_docs: company owners upload and read; admins read ------------------

create function public.is_company_owner_text(p_company_id text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.companies c
    where c.id::text = p_company_id
      and public.is_company_member(c.id, array['owner']::public.member_role[])
  );
$$;

create policy verification_docs_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'verification_docs'
    and (public.is_company_owner_text((storage.foldername(name))[1]) or (select public.is_admin()))
  );
create policy verification_docs_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'verification_docs' and public.is_company_owner_text((storage.foldername(name))[1]));

-- message_attachments: the two conversation parties ------------------------------

create policy message_attachments_select on storage.objects
  for select to authenticated
  using (bucket_id = 'message_attachments' and public.can_access_conversation_files((storage.foldername(name))[1]));
create policy message_attachments_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'message_attachments'
    and (select public.is_active_user())
    and public.can_access_conversation_files((storage.foldername(name))[1])
  );

-- exports: owner reads; only the worker (service role) writes ------------------------

create policy exports_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'exports' and (storage.foldername(name))[1] = (select auth.uid())::text);
