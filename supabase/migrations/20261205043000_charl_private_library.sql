create table public.charl_video_projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id),
  book_title text not null check (length(trim(book_title)) between 1 and 200),
  chapter_title text not null check (length(trim(chapter_title)) between 1 and 200),
  plan_json jsonb check (plan_json is null or (
    jsonb_typeof(plan_json) = 'object' and octet_length(plan_json::text) <= 3000000
  )),
  created_at timestamptz not null default now()
);
create index on public.charl_video_projects (owner_id, created_at desc, id);
alter table public.charl_video_projects enable row level security;
revoke all on public.charl_video_projects from anon, authenticated;
grant select, insert on public.charl_video_projects to authenticated;
create policy charl_project_read on public.charl_video_projects
  for select to authenticated using (owner_id = (select auth.uid()));
create policy charl_project_create on public.charl_video_projects
  for insert to authenticated with check (owner_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('charl-private-media', 'charl-private-media', false, 52428800,
  array['image/jpeg','image/png','image/webp','audio/mpeg','audio/wav',
    'video/mp4','text/plain','application/json']);

create policy charl_media_read on storage.objects
  for select to authenticated using (
    bucket_id = 'charl-private-media' and
    (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy charl_media_upload on storage.objects
  for insert to authenticated with check (
    bucket_id = 'charl-private-media' and
    cardinality(storage.foldername(name)) = 3 and
    (storage.foldername(name))[1] = (select auth.uid())::text and
    (storage.foldername(name))[3] in ('image','voice','music','effect','subtitle','video','manuscript') and
    exists (
      select 1 from public.charl_video_projects project
      where project.id::text = (storage.foldername(name))[2]
        and project.owner_id = (select auth.uid())
    )
  );
