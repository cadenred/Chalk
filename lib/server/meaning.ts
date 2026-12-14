import 'server-only';
/* Meaning-based library search without embeddings (no daily allowance to run out):
 * the small AI writes related words for each lesson once, and expands each search into related words. */
import { parseJsonLine, quickText } from './ai';
import { aiOn, env, mode } from './env';
import { admin } from './supabase';
import { findPhoto } from './images';
import type { Outline, Step } from '../types';

const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim();
/** Words joined for Postgres to_tsquery: only letters and digits, so nothing can break the query. */
export function tsTerms(words: string[]) {
  const set = new Set<string>();
  for (const w of words) for (const p of clean(w).split(/\s+/)) if (p.length > 2 && p.length < 30) set.add(p);
  return [...set].slice(0, 24).join(' | ');
}

const memo = new Map<string, string[]>();
/** Related words for a search ("how to sell banana" -> marketing, sales, business, fruit, ...). Fast or nothing. */
export async function expandQuery(q: string): Promise<string[]> {
  const k = clean(q);
  if (!k || !aiOn || env.fakeAi) return [];
  const hit = memo.get(k);
  if (hit) return hit;
  try {
    const text = await Promise.race([
      quickText({ model: env.quickModel, kind: 'intent', helper: true, maxTokens: 150, effort: 'low',
        system: 'A student is searching a library of short lessons. List 6 to 10 single words or short subject names a matching lesson might be filed under: the school subject or field, the main concepts, and plain synonyms. Reply with JSON only: {"terms":["..."]}',
        content: `Search: ${JSON.stringify(q.slice(0, 200))}` }),
      new Promise<string>((r) => setTimeout(() => r(''), 2500)),
    ]);
    const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    const terms = (Array.isArray(j?.terms) ? (j!.terms as unknown[]) : []).map(String).slice(0, 12);
    if (memo.size > 500) memo.delete(memo.keys().next().value!);
    memo.set(k, terms);
    return terms;
  } catch { return []; }
}

/** Related words for a finished lesson (for search), and a short photo search for its library card. */
export async function lessonTags(title: string, query: string, outline: Outline | null): Promise<{ tags: string; photo: string }> {
  if (!aiOn || env.fakeAi) return { tags: clean(`${title} ${query}`), photo: title };
  const steps = outline ? outline.chapters.flatMap((c) => [c.title, ...c.steps]).join('; ') : '';
  const text = await quickText({ model: env.quickModel, kind: 'intent', helper: true, maxTokens: 300, effort: 'low',
    system: 'For this lesson give: "tags", 15 to 25 search words (its school subject and field, broader and narrower topics, key terms, everyday ways a student might ask for it); and "photo", 2 to 4 plain English words for a striking, cinematic photograph that clearly stands for the topic: one strong subject, dramatic light, minimal and uncluttered, the kind of image on a film poster or magazine cover (for example "power lines sunset" for electricity, "server room lights" for database design, "night market lanterns" for marketing, "anatomical heart sculpture" for the heart, "lightning storm" for static electricity). Never office scenes, desks, computers on desks, people posing, screenshots, diagrams or text. No abstract words. Reply with JSON only: {"tags":["..."],"photo":"..."}',
    content: `Title: ${title}\nAsked: ${query}\nSteps: ${steps}`.slice(0, 2500) });
  const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  const tags = (Array.isArray(j?.tags) ? (j!.tags as unknown[]) : []).map((t) => clean(String(t))).filter(Boolean).slice(0, 30).join(', ');
  const photo = typeof j?.photo === 'string' ? clean(j.photo).split(/\s+/).slice(0, 5).join(' ') : '';
  return { tags, photo: photo || title };
}

/** The first picture shown in the lesson, with its credit. */
export function lessonImage(steps: Step[]): { url: string; credit: string | null } | null {
  for (const s of steps) for (const e of s.elements) {
    const im = e as { type: string; url?: string; credit?: string; source?: { artist?: string; license?: string; site?: string } };
    if (im.type === 'image' && im.url) return { url: im.url, credit: im.credit || (im.source ? [im.source.artist, im.source.license, im.source.site].filter(Boolean).join(' · ') : null) };
  }
  return null;
}
/** Kept for older callers: just the first picture's address. */
export function coverOf(steps: Step[]): string | null { return lessonImage(steps)?.url ?? null; }

/** A library card picture: a colourful photo of the topic; else the first picture in the lesson; else none (the card draws a chalk icon). */
export async function pickCover(photo: string, steps: Step[]): Promise<{ cover: string | null; cover_credit: string | null }> {
  const p = photo ? await findPhoto(photo).catch(() => null) : null;
  if (p) return { cover: p.url, cover_credit: p.credit };
  const im = lessonImage(steps);
  return { cover: im?.url ?? null, cover_credit: im?.credit ?? null };
}

/**
 * Older lessons: search words and a card photo, a few at a time (runs after library loads and searches).
 * Quietly does nothing before migrations 0013 and 0015.
 */
export async function backfillTags(n = 3) {
  if (mode !== 'full') return 0;
  const db = admin();
  const { data, error } = await db.from('lessons').select('id,title,query,outline,tags').eq('status', 'complete').eq('hidden', false).is('cover_at', null).order('plays', { ascending: false }).limit(n);
  if (error || !data?.length) return 0;
  let done = 0;
  for (const l of data) {
    try {
      // claim it first, so two visitors don't do the same lesson twice
      const { data: claimed } = await db.from('lessons').update({ cover_at: new Date().toISOString() }).eq('id', l.id).is('cover_at', null).select('id');
      if (!claimed?.length) continue;
      const { data: st } = await db.from('lesson_steps').select('data').eq('lesson_id', l.id).eq('status', 'ready').order('idx');
      const meta = await lessonTags(l.title || l.query, l.query, l.outline as Outline | null);
      const cover = await pickCover(meta.photo, (st || []).map((r) => r.data as Step));
      await db.from('lessons').update({ ...(l.tags ? {} : { tags: meta.tags || clean(l.title || l.query) }), ...cover }).eq('id', l.id);
      done++;
    } catch (e) { console.warn('[chalk] cover lesson', l.id, e instanceof Error ? e.message : e); }
  }
  return done;
}
