-- Run in Supabase (SQL editor) BEFORE pushing the 0020 batch.
-- Admin can reply to a feedback message; the person sees the reply as a one-time pop-up on their next visit.
alter table public.feedback add column if not exists reply text;
alter table public.feedback add column if not exists replied_at timestamptz;
alter table public.announcements add column if not exists quote text; -- "You wrote: ..." shown above a reply
