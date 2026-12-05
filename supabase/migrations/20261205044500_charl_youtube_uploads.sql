create table public.charl_youtube_uploads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  project_id uuid not null references public.charl_video_projects(id),
  channel_id text not null,
  asset_name text not null,
  title text not null,
  requested_privacy text not null check (requested_privacy in ('private','unlisted','public')),
  actual_privacy text check (actual_privacy in ('private','unlisted','public')),
  status text not null default 'uploading' check (status in ('uploading','uploaded','review')),
  video_id text,
  thumbnail_status text check (thumbnail_status in ('pending','applied','failed')),
  created_at timestamptz not null default now(),
  unique (owner_id, project_id, channel_id, asset_name)
);
alter table public.charl_youtube_uploads enable row level security;
revoke all on public.charl_youtube_uploads from anon, authenticated;
grant select, insert, update on public.charl_youtube_uploads to service_role;
