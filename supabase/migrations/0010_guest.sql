-- Chalk: guest mode (try one lesson without signing in). Run once in Supabase -> SQL Editor, BEFORE pushing. Safe to run again.
--
-- Guests are Supabase anonymous users. Their one lesson per day comes out of the same per-phone
-- daily allowance (free_daily, key 'd:<hashed device>') that accounts on that phone use, so a guest
-- lesson counts toward the 2 free a day after signing in. Networks get a generous cap on guest lessons.

-- 1. Mark guest profiles (cleared when they sign in with Google).
alter table public.profiles add column if not exists guest boolean not null default false;

-- 2. Guest lessons per network per day. Server only (RLS on, no policies).
create table if not exists public.guest_daily (
  key text not null,
  day date not null,
  used integer not null default 0,
  primary key (key, day)
);
alter table public.guest_daily enable row level security;

-- 3. Backup-AI spend on guest lessons per day (USD, estimated). Server only.
create table if not exists public.guest_spend (
  day date primary key,
  usd numeric not null default 0
);
alter table public.guest_spend enable row level security;

-- 4. A guest's one lesson: 'free', or 'device' (already used today on this phone) or 'network' (network cap reached).
create or replace function public.use_guest_lesson(p_user uuid, p_device text, p_ip text, p_ip_cap integer)
returns text language plpgsql security definer set search_path = public as $$
declare k text; ok integer; d date := (now() at time zone 'utc')::date;
begin
  k := case when coalesce(p_device, '') <> '' then 'd:' || p_device else 'u:' || p_user::text end;
  if coalesce(p_ip, '') <> '' and p_ip_cap > 0 then
    insert into guest_daily as g (key, day, used) values ('n:' || p_ip, d, 1)
      on conflict (key, day) do update set used = g.used + 1 where g.used < p_ip_cap
      returning 1 into ok;
    if ok is null then return 'network'; end if;
  end if;
  ok := null;
  insert into free_daily as f (key, day, used) values (k, d, 1)
    on conflict (key, day) do update set used = f.used + 1 where f.used < 1
    returning 1 into ok;
  if ok is null then
    if coalesce(p_ip, '') <> '' and p_ip_cap > 0 then
      update guest_daily set used = used - 1 where key = 'n:' || p_ip and day = d and used > 0;
    end if;
    return 'device';
  end if;
  insert into profiles (id) values (p_user) on conflict (id) do nothing;
  update profiles set free_key = k, guest = true where id = p_user;
  return 'free';
end $$;

-- 5. Add to today's guest backup spend, and return the new total.
create or replace function public.add_guest_spend(p_usd numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare t numeric;
begin
  insert into guest_spend as g (day, usd) values ((now() at time zone 'utc')::date, greatest(p_usd, 0))
    on conflict (day) do update set usd = g.usd + greatest(p_usd, 0)
    returning usd into t;
  return t;
end $$;

revoke execute on function public.use_guest_lesson(uuid, text, text, integer) from public, anon, authenticated;
revoke execute on function public.add_guest_spend(numeric) from public, anon, authenticated;
