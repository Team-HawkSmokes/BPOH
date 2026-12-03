-- Keyword + filter search can use the GIN index; storage object policies follow folder ownership.
begin;
select plan(7);
select tests.fixture();

-- Realistic volume (20k published jobs, rolled back with the test) so the planner chooses
-- freely; with only ~40 seeded rows any plan is a sequential scan.
insert into public.jobs (company_id, title, slug, process_type, work_mode, tools, description, status, published_at)
select tests.fx('co_y'), 'Synthetic role ' || g, 'synthetic-' || g,
       (enum_range(null::public.process_type))[1 + g % 9], 'non_voice',
       array[(array['Excel', 'Jira', 'Slack', 'Salesforce', 'Kareo', 'Xero'])[1 + g % 6]],
       'Generic back-office work number ' || g, 'published', now() - make_interval(mins => g)
from generate_series(1, 20000) g;
analyze public.jobs;

select matches(
  tests.explain($$select id from public.jobs
    where status = 'published'
      and search @@ websearch_to_tsquery('english', 'customer support')
      and process_type = 'customer_service'
      and tools @> array['Zendesk']
    order by published_at desc limit 20$$),
  'Bitmap Index Scan on jobs_(search|tools)_idx',
  'keyword + filter search uses a GIN index'
);
select matches(
  tests.explain($$select id from public.jobs
    where status = 'published'
      and search @@ websearch_to_tsquery('english', 'claims associate')
      and process_type = 'healthcare_bpo'
    order by published_at desc limit 20$$),
  'Bitmap Index Scan on jobs_search_idx',
  'keyword + process filter uses the full-text GIN index'
);

-- Storage: candidates write only into their own resume folder.
select tests.authenticate_as(tests.fx('cand_a'));
select lives_ok(
  format($$insert into storage.objects (bucket_id, name, owner_id) values ('resumes', %L, %L)$$,
         tests.fx('cand_a') || '/cv.pdf', tests.fx('cand_a')),
  'a candidate can upload into their own resume folder'
);
select throws_ok(
  format($$insert into storage.objects (bucket_id, name, owner_id) values ('resumes', %L, %L)$$,
         tests.fx('cand_b') || '/cv.pdf', tests.fx('cand_a')),
  '42501', null, 'a candidate cannot upload into another candidate''s folder'
);
select throws_ok(
  format($$insert into storage.objects (bucket_id, name, owner_id) values ('exports', %L, %L)$$,
         tests.fx('cand_a') || '/export.zip', tests.fx('cand_a')),
  '42501', null, 'exports are written by the worker only'
);

select tests.authenticate_as(tests.fx('emp_y'));
select is((select count(*)::int from storage.objects where bucket_id = 'resumes' and name like tests.fx('cand_a') || '/%'), 0,
  'other users cannot list a candidate''s resume (employers get signed URLs from the API)');

select tests.as_anon();
select is((select count(*)::int from storage.objects), 0, 'anon cannot list any private object');

select * from finish();
rollback;
