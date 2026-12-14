-- Chalk: first lessons on the backup AI, keep going / change direction, private copies, fair re-charging, My lessons.
-- Run once in Supabase -> SQL Editor BEFORE pushing. Safe to run again.

-- The person's first ever lesson (guests always) is written by the backup AI so it always works.
alter table public.lessons add column if not exists ai_first boolean not null default false;
-- What the learner asked for along the way ("use an example", "go on to X"). Every later step follows it.
alter table public.lessons add column if not exists guide text;
-- A private copy made when someone continues or redirects a lesson that isn't theirs (or is in the library).
alter table public.lessons add column if not exists parent_id uuid references public.lessons (id) on delete set null;
-- The day this lesson last used one of the learner's lessons. Same day = free; a new day with new steps = 1.
alter table public.lessons add column if not exists charged_day date;
update public.lessons set charged_day = (created_at at time zone 'utc')::date where charged_day is null and charge is not null;

-- My lessons: where in the step they stopped, and whether they ever finished it.
alter table public.progress add column if not exists frac real;
alter table public.progress add column if not exists done boolean not null default false;
create index if not exists progress_user_time on public.progress (user_id, updated_at desc);
