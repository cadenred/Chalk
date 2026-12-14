-- 0018: gift passes from Admin. Run BEFORE pushing chalk-gift-passes.zip.
-- A gift is a payments row with status 'gift' (GH₵0, provider 'gift'), so revenue, which counts only
-- status 'paid', is unchanged. Revoking marks it 'revoked' and takes the days back off the pass.

alter table public.payments drop constraint if exists payments_status_check;
alter table public.payments add constraint payments_status_check
  check (status in ('pending', 'paid', 'failed', 'gift', 'revoked'));

create or replace function public.give_pass(p_ref text, p_user uuid, p_days integer, p_name text, p_note text)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare prev timestamptz; until timestamptz;
begin
  if p_days is null or p_days < 1 or p_days > 400 then raise exception 'bad days'; end if;
  select pass_until into prev from profiles where id = p_user for update;
  if not found then raise exception 'no such person'; end if;
  until := greatest(coalesce(prev, now()), now()) + make_interval(days => p_days);
  insert into payments (reference, user_id, credits, amount_pesewas, provider, status, pass_days, pass_name, raw, paid_at)
    values (p_ref, p_user, 0, 0, 'gift', 'gift', p_days, p_name,
            jsonb_build_object('note', p_note, 'prev_until', prev, 'until', until), now());
  update profiles set pass_until = until, pass_name = p_name where id = p_user;
  return until;
end $$;

create or replace function public.revoke_gift(p_ref text) returns boolean
language plpgsql security definer set search_path = public as $$
declare u uuid; d integer;
begin
  update payments set status = 'revoked', raw = coalesce(raw, '{}'::jsonb) || jsonb_build_object('revoked_at', now())
    where reference = p_ref and status = 'gift'
    returning user_id, pass_days into u, d;
  if u is null then return false; end if;
  -- Take the gifted days back off. If nothing is left, the pass simply ends now.
  update profiles set pass_until = case
      when pass_until is null then null
      when pass_until - make_interval(days => d) <= now() then now()
      else pass_until - make_interval(days => d) end
    where id = u;
  return true;
end $$;

revoke execute on function public.give_pass(text, uuid, integer, text, text) from public, anon, authenticated;
revoke execute on function public.revoke_gift(text) from public, anon, authenticated;
