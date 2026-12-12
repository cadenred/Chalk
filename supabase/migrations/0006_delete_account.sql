-- Chalk: let people delete their account.
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- Deleting an account removes the profile, progress and questions (they cascade).
-- Kept but no longer linked to the person: payments (for your accounts), usage costs,
-- library lessons they made (shared), and the per-device free-lesson record
-- (so deleting and re-joining can't farm free lessons).

alter table public.payments alter column user_id drop not null;
alter table public.payments drop constraint if exists payments_user_id_fkey;
alter table public.payments add constraint payments_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

alter table public.signup_claims drop constraint if exists signup_claims_user_id_fkey;
alter table public.signup_claims add constraint signup_claims_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;
