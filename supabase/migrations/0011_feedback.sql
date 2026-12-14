-- Chalk: feedback and quiet watch signals.
-- Run once in Supabase -> SQL Editor BEFORE pushing. Safe to run again.

-- What people do while watching. viewer = user id, or 'd:<hashed device>' when signed out.
create table if not exists public.watch_events (
  id bigserial primary key,
  lesson_id text not null,
  viewer text not null,
  user_id uuid references auth.users (id) on delete set null,
  step integer,
  kind text not null check (kind in ('step', 'complete', 'simpler', 'ask', 'explain', 'replay', 'seek', 'fail')),
  at timestamptz not null default now()
);
create index if not exists watch_events_lesson on public.watch_events (lesson_id, at);
create index if not exists watch_events_viewer on public.watch_events (viewer, kind, at);
create index if not exists watch_events_at on public.watch_events (at);
alter table public.watch_events enable row level security; -- server only (secret key), no policies

-- Ratings, reports, Help messages and the one-time questions.
create table if not exists public.feedback (
  id bigserial primary key,
  kind text not null check (kind in ('rating', 'report', 'help', 'pass_lapse', 'lesson_fail')),
  viewer text not null,
  user_id uuid references auth.users (id) on delete set null,
  lesson_id text,
  step integer,
  up boolean,
  reasons text[] not null default '{}',
  body text,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists feedback_kind on public.feedback (kind, created_at desc);
create index if not exists feedback_viewer on public.feedback (viewer, kind, created_at desc);
create index if not exists feedback_lesson on public.feedback (lesson_id) where lesson_id is not null;
alter table public.feedback enable row level security; -- server only

-- Set when the owner restores a lesson that feedback hid, so it isn't hidden again.
alter table public.lessons add column if not exists feedback_keep boolean not null default false;
