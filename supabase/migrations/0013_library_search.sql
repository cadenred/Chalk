-- Chalk: library search that understands meaning ("how to sell banana" finds Marketing), and a picture per lesson.
-- Run once in Supabase -> SQL Editor BEFORE pushing. Safe to run again.

-- Related words written by the small AI when a lesson finishes (broader fields, everyday phrasings).
alter table public.lessons add column if not exists tags text;
alter table public.lessons add column if not exists tag_search tsvector generated always as (to_tsvector('english', coalesce(tags, ''))) stored;
create index if not exists lessons_tag_search_idx on public.lessons using gin (tag_search);
-- A picture from the lesson for the library card.
alter table public.lessons add column if not exists cover text;

-- q: what was typed. terms: related words, already cleaned, joined with " | ".
create or replace function public.search_lessons2(q text, terms text default '', lim integer default 20)
returns table (id uuid, slug text, title text, subject text, query text, step_count integer, duration_s integer, plays integer, cover text, score real)
language sql stable set search_path = public, extensions as $$
  with t as (
    select websearch_to_tsquery('english', q) as a,
           case when coalesce(terms, '') = '' then websearch_to_tsquery('english', q) else to_tsquery('english', terms) end as b
  )
  select l.id, l.slug, l.title, l.subject, l.query, l.step_count, l.duration_s, l.plays, l.cover,
    (ts_rank(l.search, t.a) * 2 + ts_rank(l.search, t.b) + ts_rank(l.tag_search, t.b) * 1.5 + ts_rank(l.tag_search, t.a)
      + similarity(coalesce(l.title, ''), q) + greatest(similarity(l.query, q) - 0.1, 0))::real as score
  from lessons l, t
  where l.status = 'complete' and not l.hidden
    and (l.search @@ t.a or l.search @@ t.b or l.tag_search @@ t.a or l.tag_search @@ t.b
      or similarity(coalesce(l.title, ''), q) > 0.22 or similarity(l.query, q) > 0.25)
  order by score desc
  limit lim;
$$;
