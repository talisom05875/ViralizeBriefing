-- Execute uma vez em um projeto Supabase novo, pelo SQL Editor.
begin;
create extension if not exists pgcrypto;
create table if not exists public.vb_clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  logo text not null default '' check (char_length(logo) <= 280000),
  token text not null unique check (token ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create table if not exists public.vb_briefs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.vb_clients(id) on delete restrict,
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'waiting' check(status in ('waiting','received','review','production','completed')),
  answers jsonb not null default '{}'::jsonb,
  delegated boolean not null default false,
  submitted_at timestamptz,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(client_id, month)
);
create table if not exists public.vb_comments (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.vb_briefs(id) on delete cascade,
  body text not null check(char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create table if not exists public.vb_files (
  id uuid primary key default gen_random_uuid(),
  brief_id uuid not null references public.vb_briefs(id) on delete cascade,
  name text not null,
  object_path text not null unique,
  mime text not null,
  size bigint not null check(size between 1 and 41943040),
  created_at timestamptz not null default now()
);
create index if not exists vb_briefs_client_idx on public.vb_briefs(client_id, month desc);
create index if not exists vb_comments_brief_idx on public.vb_comments(brief_id, created_at);
create index if not exists vb_files_brief_idx on public.vb_files(brief_id);
alter table public.vb_clients enable row level security;
alter table public.vb_briefs enable row level security;
alter table public.vb_comments enable row level security;
alter table public.vb_files enable row level security;
revoke all on public.vb_clients, public.vb_briefs, public.vb_comments, public.vb_files from anon, authenticated;
grant all on public.vb_clients, public.vb_briefs, public.vb_comments, public.vb_files to service_role;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('viralize-briefing-private','viralize-briefing-private',false,41943040,
array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif','video/mp4','video/quicktime','video/webm','video/mpeg','video/x-msvideo','video/x-m4v'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
-- Lock the briefing row during file metadata insertion/removal, to respect production locks.
create or replace function public.vb_add_file(p_brief uuid,p_name text,p_path text,p_mime text,p_size bigint)
returns setof public.vb_files language plpgsql security invoker set search_path=public as $$
begin
  perform 1 from public.vb_briefs where id=p_brief and status in ('waiting','received','review') for update;
  if not found then return; end if;
  return query insert into public.vb_files(brief_id,name,object_path,mime,size)
  values(p_brief,p_name,p_path,p_mime,p_size) returning *;
end; $$;
create or replace function public.vb_remove_file(p_file uuid,p_brief uuid)
returns setof public.vb_files language plpgsql security invoker set search_path=public as $$
begin
  perform 1 from public.vb_briefs where id=p_brief and status in ('waiting','received','review') for update;
  if not found then return; end if;
  return query delete from public.vb_files where id=p_file and brief_id=p_brief returning *;
end; $$;
revoke all on function public.vb_add_file(uuid,text,text,text,bigint), public.vb_remove_file(uuid,uuid) from public, anon, authenticated;
grant execute on function public.vb_add_file(uuid,text,text,text,bigint), public.vb_remove_file(uuid,uuid) to service_role;
commit;
