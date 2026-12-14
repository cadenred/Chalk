-- Chalk: Admin people counts, messages to users, and the funnel.
-- Run once in Supabase -> SQL Editor BEFORE pushing. Safe to run again.

-- 1. People, not logins: remember that an account started as a guest.
alter table public.profiles add column if not exists was_guest boolean not null default false;
alter table public.profiles add column if not exists converted_at timestamptz;
-- When this person last saw the "what's new" popup.
alter table public.profiles add column if not exists news_seen_at timestamptz;

-- 2. Messages from the owner. to_user null = everyone. Server only (RLS on, no policies).
create table if not exists public.announcements (
  id bigserial primary key,
  title text,
  body text not null,
  to_user uuid references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  ends_at timestamptz
);
create index if not exists announcements_at on public.announcements (created_at desc);
alter table public.announcements enable row level security;

-- 3. The funnel: one row per moment. vid = a random id kept on the phone, so a visitor who
--    signs in later is the same person. Server only.
create table if not exists public.visits (
  id bigserial primary key,
  vid text not null,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('landing', 'try', 'open', 'start', 'done', 'signin', 'wait')),
  lesson_id text,
  ms integer,
  at timestamptz not null default now()
);
create index if not exists visits_vid on public.visits (vid, kind);
create index if not exists visits_user on public.visits (user_id) where user_id is not null;
create index if not exists visits_at on public.visits (at);
alter table public.visits enable row level security;
