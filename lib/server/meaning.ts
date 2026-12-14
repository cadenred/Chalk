import 'server-only';
/* Meaning-based library search without embeddings (no daily allowance to run out):
 * the small AI writes related words for each lesson once, and expands each search into related words. */
import { parseJsonLine, quickText } from './ai';
import { aiOn, env, mode } from './env';
import { admin } from './supabase';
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

/** Related words for a finished lesson, kept on the lesson for search. */
export async function lessonTags(title: string, query: string, outline: Outline | null): Promise<string> {
  if (!aiOn || env.fakeAi) return clean(`${title} ${query}`);
  const steps = outline ? outline.chapters.flatMap((c) => [c.title, ...c.steps]).join('; ') : '';
  const text = await quickText({ model: env.quickModel, kind: 'intent', helper: true, maxTokens: 250, effort: 'low',
    system: 'List 15 to 25 search words for this lesson: its school subject and field, broader and narrower topics, key terms, and everyday ways a student might ask for it. Reply with JSON only: {"tags":["..."]}',
    content: `Title: ${title}\nAsked: ${query}\nSteps: ${steps}`.slice(0, 2500) });
  const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  return (Array.isArray(j?.tags) ? (j!.tags as unknown[]) : []).map((t) => clean(String(t))).filter(Boolean).slice(0, 30).join(', ');
}

/** The first picture shown in the lesson, for its library card. */
export function coverOf(steps: Step[]): string | null {
  for (const s of steps) for (const e of s.elements) if (e.type === 'image' && (e as { url?: string }).url) return (e as { url: string }).url;
  return null;
}

/** Tag a few finished lessons that don't have words yet (older lessons). Quietly does nothing before migration 0013. */
export async function backfillTags(n = 3) {
  if (mode !== 'full') return 0;
  const db = admin();
  const { data, error } = await db.from('lessons').select('id,title,query,outline').eq('status', 'complete').is('tags', null).limit(n);
  if (error || !data?.length) return 0;
  let done = 0;
  for (const l of data) {
    try {
      const { data: st } = await db.from('lesson_steps').select('data').eq('lesson_id', l.id).eq('status', 'ready').order('idx');
      const tags = await lessonTags(l.title || l.query, l.query, l.outline as Outline | null);
      await db.from('lessons').update({ tags: tags || clean(l.title || l.query), cover: coverOf((st || []).map((r) => r.data as Step)) }).eq('id', l.id);
      done++;
    } catch (e) { console.warn('[chalk] tag lesson', l.id, e instanceof Error ? e.message : e); }
  }
  return done;
}
