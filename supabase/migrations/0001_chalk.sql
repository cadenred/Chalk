-- Chalk schema. Apply once in the Supabase SQL editor (or `supabase db push`).
-- Server routes write with the secret key (which bypasses RLS); browsers only read
-- what the policies below allow.

create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- ---------- profiles ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  phone text,
  free_lessons integer not null default 2 check (free_lessons >= 0),
  credits integer not null default 0 check (credits >= 0),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
drop policy if exists "read own profile" on public.profiles;
create policy "read own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, phone) values (new.id, new.phone) on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- lessons ----------
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  query text not null,
  title text,
  subject text,
  outline jsonb,
  status text not null default 'generating' check (status in ('generating', 'complete', 'failed')),
  step_count integer,
  duration_s integer,
  created_by uuid references auth.users (id) on delete set null,
  charge text, -- 'free' or 'credit': what was spent to create it, refunded if generation fails at once
  plays integer not null default 0,
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(query, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(subject, '')), 'C')
  ) stored,
  embedding extensions.vector(768),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists lessons_search_idx on public.lessons using gin (search);
create index if not exists lessons_title_trgm on public.lessons using gin (title extensions.gin_trgm_ops);
create index if not exists lessons_status_idx on public.lessons (status, created_at desc);
alter table public.lessons enable row level security;
drop policy if exists "read finished or own lessons" on public.lessons;
create policy "read finished or own lessons" on public.lessons for select to anon, authenticated
  using (status = 'complete' or created_by = (select auth.uid()));

create table if not exists public.lesson_steps (
  lesson_id uuid not null references public.lessons (id) on delete cascade,
  idx integer not null,
  status text not null default 'generating' check (status in ('generating', 'ready', 'failed')),
  data jsonb,
  started_at timestamptz not null default now(),
  primary key (lesson_id, idx)
);
alter table public.lesson_steps enable row level security;
drop policy if exists "read ready steps of visible lessons" on public.lesson_steps;
create policy "read ready steps of visible lessons" on public.lesson_steps for select to anon, authenticated
  using (status = 'ready' and exists (select 1 from public.lessons l where l.id = lesson_id and (l.status = 'complete' or l.created_by = (select auth.uid()))));

-- Cached asides (Simpler, tap explanations), shared by everyone who watches the lesson.
create table if not exists public.asides (
  lesson_id text not null,
  step_idx integer not null,
  kind text not null,
  key text not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (lesson_id, step_idx, kind, key)
);
alter table public.asides enable row level security;
drop policy if exists "read asides" on public.asides;
create policy "read asides" on public.asides for select to anon, authenticated using (true);

-- ---------- questions (for the per-lesson limit) ----------
create table if not exists public.questions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  question text not null,
  created_at timestamptz not null default now()
);
create index if not exists questions_user_lesson on public.questions (user_id, lesson_id);
alter table public.questions enable row level security;
drop policy if exists "read own questions" on public.questions;
create policy "read own questions" on public.questions for select to authenticated using (user_id = (select auth.uid()));

-- ---------- progress (resume on any device) ----------
create table if not exists public.progress (
  user_id uuid not null references auth.users (id) on delete cascade,
  lesson_id text not null,
  title text,
  step integer,
  updated_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
alter table public.progress enable row level security;
drop policy if exists "own progress" on public.progress;
create policy "own progress" on public.progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------- payments ----------
create table if not exists public.payments (
  reference text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  credits integer not null,
  amount_pesewas integer not null,
  provider text,
  phone text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  raw jsonb,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.payments enable row level security;
drop policy if exists "read own payments" on public.payments;
create policy "read own payments" on public.payments for select to authenticated using (user_id = (select auth.uid()));

-- ---------- functions (server only) ----------
-- Take one lesson from the free allowance first, then from credits. Returns 'free', 'credit' or null.
create or replace function public.spend_lesson(p_user uuid) returns text
language plpgsql security definer set search_path = public as $$
declare ok integer;
begin
  update profiles set free_lessons = free_lessons - 1 where id = p_user and free_lessons > 0 returning 1 into ok;
  if ok is not null then return 'free'; end if;
  update profiles set credits = credits - 1 where id = p_user and credits > 0 returning 1 into ok;
  if ok is not null then return 'credit'; end if;
  return null;
end $$;

create or replace function public.refund_lesson(p_user uuid, p_kind text) returns void
language sql security definer set search_path = public as $$
  update profiles set
    free_lessons = free_lessons + case when p_kind = 'free' then 1 else 0 end,
    credits = credits + case when p_kind = 'credit' then 1 else 0 end
  where id = p_user;
$$;

-- Mark a payment paid and add its credits exactly once. Returns true the first time.
create or replace function public.credit_payment(p_ref text, p_raw jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid; c integer;
begin
  -- only credit when Paystack reports at least the amount we asked for, in cedis
  update payments set status = 'paid', paid_at = now(), raw = p_raw
    where reference = p_ref and status <> 'paid'
      and amount_pesewas <= coalesce((p_raw->>'amount')::integer, 0)
      and upper(coalesce(p_raw->>'currency', 'GHS')) = 'GHS'
    returning user_id, credits into u, c;
  if u is null then return false; end if;
  update profiles set credits = credits + c where id = u;
  return true;
end $$;

create or replace function public.increment_plays(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update lessons set plays = plays + 1 where id = p_id;
$$;

revoke execute on function public.spend_lesson(uuid) from public, anon, authenticated;
revoke execute on function public.refund_lesson(uuid, text) from public, anon, authenticated;
revoke execute on function public.credit_payment(text, jsonb) from public, anon, authenticated;
revoke execute on function public.increment_plays(uuid) from public, anon, authenticated;

-- Library search: full text + title similarity, plus meaning when an embedding is given.
create or replace function public.search_lessons(q text, q_embedding extensions.vector(768) default null, lim integer default 20)
returns table (id uuid, slug text, title text, subject text, query text, step_count integer, duration_s integer, plays integer, score real)
language sql stable set search_path = public, extensions as $$
  select l.id, l.slug, l.title, l.subject, l.query, l.step_count, l.duration_s, l.plays,
    (ts_rank(l.search, websearch_to_tsquery('english', q)) * 2
      + similarity(coalesce(l.title, ''), q)
      + greatest(similarity(l.query, q) - 0.1, 0)
      + case when q_embedding is not null and l.embedding is not null then greatest(0, 1 - (l.embedding <=> q_embedding)) * 1.5 else 0 end)::real as score
  from lessons l
  where l.status = 'complete'
    and (
      l.search @@ websearch_to_tsquery('english', q)
      or similarity(coalesce(l.title, ''), q) > 0.15
      or similarity(l.query, q) > 0.25
      or (q_embedding is not null and l.embedding is not null and (l.embedding <=> q_embedding) < 0.35)
    )
  order by score desc
  limit lim;
$$;

-- ---------- storage for narration audio ----------
insert into storage.buckets (id, name, public) values ('lesson-audio', 'lesson-audio', true)
on conflict (id) do nothing;
