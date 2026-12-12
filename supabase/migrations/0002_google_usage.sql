-- Chalk update 2: Google sign-in, signup limits, cost logging.
-- Run once in the Supabase SQL editor, after 0001_chalk.sql. Safe to run again.

-- ---------- profiles: email + free lessons are claimed once, not given on insert ----------
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists free_claimed boolean not null default false;
-- accounts that already exist got their free lessons when they were made
update public.profiles set free_claimed = true where free_claimed = false and created_at < now();
alter table public.profiles alter column free_lessons set default 0;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, phone, email) values (new.id, new.phone, new.email) on conflict (id) do nothing;
  return new;
end $$;

-- ---------- signup claims: one free allowance per device, a few per network per day ----------
create table if not exists public.signup_claims (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete cascade,
  device text,   -- hashed device id
  ip text,       -- hashed IP
  granted boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists signup_claims_device on public.signup_claims (device) where granted;
create index if not exists signup_claims_ip on public.signup_claims (ip, created_at) where granted;
alter table public.signup_claims enable row level security;

-- Gives a new account its free lessons once. Returns the number granted (0 if this device or
-- network already used its allowance), or -1 if the account had already claimed.
create or replace function public.claim_free_lessons(p_user uuid, p_device text, p_ip text, p_free integer, p_ip_limit integer)
returns integer language plpgsql security definer set search_path = public as $$
declare ok integer; g boolean := true;
begin
  update profiles set free_claimed = true where id = p_user and not free_claimed returning 1 into ok;
  if ok is null then return -1; end if;
  if coalesce(p_device, '') <> '' and exists (select 1 from signup_claims where device = p_device and granted) then g := false;
  elsif coalesce(p_ip, '') <> '' and (select count(*) from signup_claims where ip = p_ip and granted and created_at > now() - interval '1 day') >= p_ip_limit then g := false;
  end if;
  insert into signup_claims (user_id, device, ip, granted) values (p_user, nullif(p_device, ''), nullif(p_ip, ''), g);
  if g then
    update profiles set free_lessons = free_lessons + p_free where id = p_user;
    return p_free;
  end if;
  return 0;
end $$;
revoke execute on function public.claim_free_lessons(uuid, text, text, integer, integer) from public, anon, authenticated;

-- ---------- usage log: real AI and voice usage, to price from real costs ----------
create table if not exists public.usage_log (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  lesson_id text,
  kind text not null,            -- lesson, ask, simpler, explain, image, embed, tts
  provider text,                 -- claude, gemini, google-tts
  model text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  thinking_tokens integer not null default 0,
  tts_chars integer not null default 0
);
create index if not exists usage_log_lesson on public.usage_log (lesson_id);
create index if not exists usage_log_time on public.usage_log (created_at desc);
alter table public.usage_log enable row level security;
-- no policies: only the server (secret key) reads and writes it
