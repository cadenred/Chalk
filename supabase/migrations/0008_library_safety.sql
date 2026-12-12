-- Chalk: keep the shared library clean.
-- Run once in Supabase -> SQL Editor. Safe to run again.

-- hidden = never in the public library or search (sensitive topics, or hidden by you in Admin).
alter table public.lessons add column if not exists hidden boolean not null default false;
alter table public.lessons add column if not exists hidden_reason text;
-- why a lesson failed, so Admin can show it
alter table public.lessons add column if not exists error text;

-- Search skips hidden lessons.
create or replace function public.search_lessons(q text, q_embedding extensions.vector(768) default null, lim integer default 20)
returns table (id uuid, slug text, title text, subject text, query text, step_count integer, duration_s integer, plays integer, score real)
language sql stable set search_path = public, extensions as $$
  select l.id, l.slug, l.title, l.subject, l.query, l.step_count, l.duration_s, l.plays,
    (ts_rank(l.search, websearch_to_tsquery('english', q)) * 2
      + similarity(coalesce(l.title, ''), q)
      + greatest(similarity(l.query, q) - 0.1, 0)
      + case when q_embedding is not null and l.embedding is not null then greatest(0, 1 - (l.embedding <=> q_embedding)) * 1.5 else 0 end)::real as score
  from lessons l
  where l.status = 'complete' and not l.hidden
    and (
      l.search @@ websearch_to_tsquery('english', q)
      or similarity(coalesce(l.title, ''), q) > 0.15
      or similarity(l.query, q) > 0.25
      or (q_embedding is not null and l.embedding is not null and (l.embedding <=> q_embedding) < 0.35)
    )
  order by score desc
  limit lim;
$$;

-- Direct database reads (anon key) also skip hidden lessons, except your own.
drop policy if exists "read finished or own lessons" on public.lessons;
create policy "read finished or own lessons" on public.lessons for select to anon, authenticated
  using ((status = 'complete' and not hidden) or created_by = (select auth.uid()));

-- Hide explicit lessons already made (you can unhide any of them in Admin -> Library).
update public.lessons set hidden = true, hidden_reason = 'sensitive'
  where not hidden and (coalesce(title, '') || ' ' || query) ~* '\m(porn\w*|anal|fetish\w*|nsfw|nudes?|blowjobs?|orgasms?|bdsm|kinks?|erotic\w*|masturbat\w*|sex positions?)\M';
