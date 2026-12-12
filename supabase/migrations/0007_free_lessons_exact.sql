-- Chalk: new accounts get exactly CHALK_SIGNUP_FREE free lessons (default 2), never more.
-- Run once in Supabase -> SQL Editor. Safe to run again. Changes nobody's current balance.

-- 1. Accounts start at 0; the grant below sets the real number.
alter table public.profiles alter column free_lessons set default 0;

-- 2. The grant SETS the balance (not adds to it), so a leftover column default can't stack on top.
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
  update profiles set free_lessons = case when g then p_free else 0 end where id = p_user;
  return case when g then p_free else 0 end;
end $$;
revoke execute on function public.claim_free_lessons(uuid, text, text, integer, integer) from public, anon, authenticated;
