-- Chalk: a colourful topic photo for every library card, and pictures on messages.
-- Run once in Supabase -> SQL Editor BEFORE pushing (after 0013 and 0014). Safe to run again.

-- 1. Library card photo: who made it and under which licence (shown small on the card), and when Chalk last looked for one.
alter table public.lessons add column if not exists cover_credit text;
alter table public.lessons add column if not exists cover_at timestamptz;

-- search_lessons2 now also returns cover_credit (its result changes, so it is dropped and made again).
drop function if exists public.search_lessons2(text, text, integer);
create or replace function public.search_lessons2(q text, terms text default '', lim integer default 20)
returns table (id uuid, slug text, title text, subject text, query text, step_count integer, duration_s integer, plays integer, cover text, cover_credit text, score real)
language sql stable set search_path = public, extensions as $$
  with t as (
    select websearch_to_tsquery('english', q) as a,
           case when coalesce(terms, '') = '' then websearch_to_tsquery('english', q) else to_tsquery('english', terms) end as b
  )
  select l.id, l.slug, l.title, l.subject, l.query, l.step_count, l.duration_s, l.plays, l.cover, l.cover_credit,
    (ts_rank(l.search, t.a) * 2 + ts_rank(l.search, t.b) + ts_rank(l.tag_search, t.b) * 1.5 + ts_rank(l.tag_search, t.a)
      + similarity(coalesce(l.title, ''), q) + greatest(similarity(l.query, q) - 0.1, 0))::real as score
  from lessons l, t
  where l.status = 'complete' and not l.hidden
    and (l.search @@ t.a or l.search @@ t.b or l.tag_search @@ t.a or l.tag_search @@ t.b
      or similarity(coalesce(l.title, ''), q) > 0.22 or similarity(l.query, q) > 0.25)
  order by score desc
  limit lim;
$$;

-- 2. Messages: which of Chalk's drawings to show above the text (null = take turns), or a picture link.
alter table public.announcements add column if not exists art integer;

-- 3. The 20 photos that take turns on messages. The app fills them in from Wikimedia Commons / Openverse
--    (with credits); the owner can swap any of them in Admin -> Messages. Server only.
create table if not exists public.news_photos (
  slot integer primary key check (slot between 0 and 19),
  query text not null,
  url text,
  credit text,
  source_url text,
  updated_at timestamptz not null default now()
);
alter table public.news_photos enable row level security;
