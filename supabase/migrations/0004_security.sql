-- Chalk security hardening: rate limits, locked-down tables, stricter payment checks.
-- Run once in Supabase -> SQL Editor. Safe to run again.

-- ---------- 1. Row level security on EVERY table in public ----------
-- Belt and braces: even a table added later without RLS gets it turned on when this is re-run.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------- 2. The browser can't write anything except its own Resume position ----------
-- Credits, passes, free lessons, payments, lessons and steps are only ever changed by the
-- server (secret key) or by the functions below. Inspect/devtools can't reach them.
do $$
declare t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> 'progress' loop
    execute format('revoke insert, update, delete, truncate on public.%I from anon, authenticated', t.tablename);
  end loop;
end $$;
revoke insert, update, delete, truncate on public.progress from anon;

-- ---------- 3. Rate limits (fixed windows, shared by every server instance) ----------
create table if not exists public.rate_hits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_hits enable row level security;
revoke all on public.rate_hits from anon, authenticated;

-- Count one hit for p_key in the current p_window_s-second window.
-- Returns true if still within p_limit, false if over it.
create or replace function public.rate_hit(p_key text, p_window_s integer, p_limit integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare w timestamptz; n integer;
begin
  w := to_timestamp(floor(extract(epoch from now()) / p_window_s) * p_window_s);
  insert into rate_hits (key, window_start, hits) values (p_key, w, 1)
    on conflict (key, window_start) do update set hits = rate_hits.hits + 1
    returning hits into n;
  -- tidy up old windows now and then
  if random() < 0.01 then delete from rate_hits where window_start < now() - interval '2 days'; end if;
  return n <= p_limit;
end $$;
revoke execute on function public.rate_hit(text, integer, integer) from public, anon, authenticated;

-- ---------- 4. Payments: grant only for the exact Paystack transaction, in cedis, at full price ----------
create or replace function public.credit_payment(p_ref text, p_raw jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid; c integer; d integer; n text;
begin
  if coalesce(p_raw->>'reference', '') <> p_ref then return false; end if;
  if upper(coalesce(p_raw->>'currency', '')) <> 'GHS' then return false; end if;
  if coalesce(p_raw->>'status', '') <> 'success' then return false; end if;
  update payments set status = 'paid', paid_at = now(), raw = p_raw
    where reference = p_ref and status <> 'paid'
      and amount_pesewas <= coalesce((p_raw->>'amount')::integer, 0)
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
revoke execute on function public.credit_payment(text, jsonb) from public, anon, authenticated;

-- ---------- 5. Server-only functions stay server-only ----------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.proname in ('spend_lesson', 'use_lesson', 'refund_lesson', 'credit_payment', 'increment_plays', 'claim_free_lessons', 'rate_hit')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
