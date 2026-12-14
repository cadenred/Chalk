-- Chalk: your own pictures for messages, and better library photos.
-- Run once in Supabase -> SQL Editor BEFORE pushing (after 0015). Safe to run again.

-- 1. Pictures you upload in Admin -> Messages, kept for reuse. Server only (RLS on, no policies).
create table if not exists public.news_images (
  id bigserial primary key,
  url text not null,
  path text,
  created_at timestamptz not null default now()
);
alter table public.news_images enable row level security;

-- 2. The picture a message shows (null = take turns through the built-in set).
alter table public.announcements add column if not exists image text;

-- 3. Public storage folder for those pictures (anyone can view; only the server can upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('news-images', 'news-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- 4. Library cards: look again for cooler photos (each lesson is redone a few at a time as people open the Library).
update public.lessons set cover_at = null where cover_at is not null;
