-- 0019: log of guest starts that failed the quick safety check (or the guest sign-in). Run BEFORE pushing chalk-guest-check.zip.
-- No personal data: only the reason, a browser family and platform, and the time.
create table if not exists public.guest_start_fails (
  id bigserial primary key,
  at timestamptz not null default now(),
  reason text not null,
  code text,
  browser text not null,
  platform text not null,
  retried boolean not null default false
);
create index if not exists guest_start_fails_at on public.guest_start_fails (at desc);
alter table public.guest_start_fails enable row level security;
-- no policies: only the server (service key) reads or writes it
