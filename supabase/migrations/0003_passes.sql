-- Chalk passes: unlimited lessons for a set number of days, plus the one-off Starter pack.
-- Run once in Supabase → SQL Editor. Safe to run again.

alter table public.profiles add column if not exists pass_until timestamptz;
alter table public.profiles add column if not exists pass_name text;

alter table public.payments add column if not exists pass_days integer not null default 0;
alter table public.payments add column if not exists pass_name text;

-- Mark a payment paid exactly once. A pass adds days (stacking on any time left); a pack adds lessons.
create or replace function public.credit_payment(p_ref text, p_raw jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid; c integer; d integer; n text;
begin
  update payments set status = 'paid', paid_at = now(), raw = p_raw
    where reference = p_ref and status <> 'paid'
      and amount_pesewas <= coalesce((p_raw->>'amount')::integer, 0)
      and upper(coalesce(p_raw->>'currency', 'GHS')) = 'GHS'
    returning user_id, credits, pass_days, pass_name into u, c, d, n;
  if u is null then return false; end if;
  if coalesce(d, 0) > 0 then
    update profiles set
      pass_until = greatest(coalesce(pass_until, now()), now()) + make_interval(days => d),
      pass_name = n
    where id = u;
  else
    update profiles set credits = credits + c where id = u;
  end if;
  return true;
end $$;

-- Use one new lesson. Active pass first ('pass', or 'cap' past the daily fair-use limit),
-- then free lessons ('free'), then credits ('credit'). null = nothing left.
create or replace function public.use_lesson(p_user uuid, p_cap integer) returns text
language plpgsql security definer set search_path = public as $$
declare until timestamptz; used integer; ok integer;
begin
  select pass_until into until from profiles where id = p_user;
  if until is not null and until > now() then
    select count(*) into used from lessons
      where created_by = p_user and charge = 'pass' and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    if used >= p_cap then return 'cap'; end if;
    return 'pass';
  end if;
  update profiles set free_lessons = free_lessons - 1 where id = p_user and free_lessons > 0 returning 1 into ok;
  if ok is not null then return 'free'; end if;
  update profiles set credits = credits - 1 where id = p_user and credits > 0 returning 1 into ok;
  if ok is not null then return 'credit'; end if;
  return null;
end $$;

revoke execute on function public.credit_payment(text, jsonb) from public, anon, authenticated;
revoke execute on function public.use_lesson(uuid, integer) from public, anon, authenticated;

-- ---------- owner admin: names and avatars from Google, last active ----------
alter table public.profiles add column if not exists name text;
alter table public.profiles add column if not exists avatar_url text;
alter table public.profiles add column if not exists last_seen timestamptz;
alter table public.profiles add column if not exists email text;

-- backfill existing users from their Google profile
update public.profiles p set
  name = coalesce(p.name, u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name'),
  avatar_url = coalesce(p.avatar_url, u.raw_user_meta_data->>'avatar_url', u.raw_user_meta_data->>'picture'),
  email = coalesce(p.email, u.email)
from auth.users u where u.id = p.id;

-- new users: copy name/avatar/email in at sign-up
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, phone, email, name, avatar_url)
  values (new.id, new.phone, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
          coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'))
  on conflict (id) do nothing;
  return new;
end $$;

create index if not exists lessons_created_by on public.lessons (created_by, created_at desc);
