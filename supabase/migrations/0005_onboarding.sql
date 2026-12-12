-- Chalk onboarding: what the user studies (orders library suggestions) and whether they've seen onboarding.
-- Run once in Supabase -> SQL Editor. Safe to run again.

alter table public.profiles add column if not exists study text;
alter table public.profiles add column if not exists onboarded_at timestamptz;

-- People who already had an account before onboarding existed skip it.
-- (Preview it any time at /?onboarding=1.)
update public.profiles set onboarded_at = now()
  where onboarded_at is null and created_at < now() - interval '1 minute';

-- The browser still can't write profiles: only the server (secret key) sets these.
revoke insert, update, delete, truncate on public.profiles from anon, authenticated;
