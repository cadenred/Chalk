-- Chalk: library cards show the lesson's own board drawing; a photo only when it truly shows the thing.
-- Run once in Supabase -> SQL Editor BEFORE pushing (after 0016). Safe to run again.
-- Clears the photos picked so far; each lesson is checked again a few at a time as people open the Library.
update public.lessons set cover = null, cover_credit = null, cover_at = null where cover is not null or cover_at is not null;
