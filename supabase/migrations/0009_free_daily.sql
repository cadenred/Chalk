-- Chalk: free lessons become a DAILY allowance (CHALK_FREE_PER_DAY, default 2), shared per device.
-- Run once in Supabase -> SQL Editor. Safe to run again.
--
-- How it works
--   * Every account gets a free_key when it first signs in: its phone (device cookie, hashed).
--     A second account on the same phone gets the SAME key, so they share one daily allowance.
--     Networks (IP addresses) never reduce anyone's allowance: campus Wi-Fi and mobile carriers put many
--     students behind one IP. Sign-ups still log the (hashed) IP so Admin can show busy networks.
--   * free_daily counts free lessons used per key per day (UTC = Ghana time). Nothing stacks or carries over:
--     each day starts at 0 used, so everyone tops back up to the daily number at midnight.
--   * use_lesson spends free first, then a pass, then Starter lessons.

-- 1. Which allowance each account draws from.
alter table public.profiles add column if not exists free_key text;

-- 2. Free lessons used per allowance per day. Server only (RLS on, no policies).
create table if not exists public.free_daily (
  key text not null,
  day date not null,
  used integer not null default 0,
  primary key (key, day)
);
alter table public.free_daily enable row level security;

-- 3. Existing accounts: draw from the device (or network) they first signed in on.
update public.profiles p set free_key = coalesce('d:' || s.device, 'u:' || p.id::text)
from (select distinct on (user_id) user_id, device, ip from public.signup_claims where user_id is not null order by user_id, created_at) s
where s.user_id = p.id and p.free_key is null;
update public.profiles set free_key = 'u:' || id::text where free_key is null and free_claimed;
-- If an earlier copy of this file linked anyone to a network allowance, give them their own.
update public.profiles set free_key = 'u:' || id::text where free_key like 'n:%';

-- 4. First sign-in: link the account to its allowance. Returns free lessons left today (or -1 if already linked).
--    p_ip is only logged (Admin shows busy networks); p_ip_limit is no longer used and kept so the call stays the same.
create or replace function public.claim_free_lessons(p_user uuid, p_device text, p_ip text, p_free integer, p_ip_limit integer)
returns integer language plpgsql security definer set search_path = public as $$
declare ok integer; k text; seen boolean := false; u integer;
begin
  update profiles set free_claimed = true where id = p_user and not free_claimed returning 1 into ok;
  if ok is null then return -1; end if;
  if coalesce(p_device, '') <> '' then
    seen := exists (select 1 from signup_claims where device = p_device);
  end if;
  -- same phone as an earlier account: share its allowance (granted = false marks the repeat)
  k := case when coalesce(p_device, '') <> '' then 'd:' || p_device else 'u:' || p_user::text end;
  insert into signup_claims (user_id, device, ip, granted) values (p_user, nullif(p_device, ''), nullif(p_ip, ''), not seen);
  update profiles set free_key = k, free_lessons = 0 where id = p_user;
  select used into u from free_daily where key = k and day = (now() at time zone 'utc')::date;
  return greatest(p_free - coalesce(u, 0), 0);
end $$;

-- 5. Spend one lesson: free first, then pass, then Starter lessons.
drop function if exists public.use_lesson(uuid, integer);
create or replace function public.use_lesson(p_user uuid, p_cap integer, p_free integer default 2) returns text
language plpgsql security definer set search_path = public as $$
declare k text; until timestamptz; used integer; ok integer;
begin
  select free_key, pass_until into k, until from profiles where id = p_user;
  if k is not null and p_free > 0 then
    insert into free_daily as f (key, day, used) values (k, (now() at time zone 'utc')::date, 1)
      on conflict (key, day) do update set used = f.used + 1 where f.used < p_free
      returning 1 into ok;
    if ok is not null then return 'free'; end if;
  end if;
  if until is not null and until > now() then
    select count(*) into used from lessons
      where created_by = p_user and charge = 'pass' and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc';
    if used >= p_cap then return 'cap'; end if;
    return 'pass';
  end if;
  update profiles set credits = credits - 1 where id = p_user and credits > 0 returning 1 into ok;
  if ok is not null then return 'credit'; end if;
  return null;
end $$;

-- 6. Give a lesson back (a failed lesson): a free one goes back into today's allowance.
create or replace function public.refund_lesson(p_user uuid, p_kind text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind = 'free' then
    update free_daily set used = used - 1
      where key = (select free_key from profiles where id = p_user) and day = (now() at time zone 'utc')::date and used > 0;
  elsif p_kind = 'credit' then
    update profiles set credits = credits + 1 where id = p_user;
  end if;
end $$;

revoke execute on function public.claim_free_lessons(uuid, text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.use_lesson(uuid, integer, integer) from public, anon, authenticated;
revoke execute on function public.refund_lesson(uuid, text) from public, anon, authenticated;
