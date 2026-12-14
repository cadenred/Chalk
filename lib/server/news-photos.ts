import 'server-only';
import { findPhoto } from './images';
import { admin } from './supabase';

/** What the 20 message photos show, until the owner swaps one in Admin -> Messages. */
export const THEMES = [
  'chalkboard mathematics', 'open notebook pen', 'circuit board closeup', 'laboratory glassware', 'night sky stars',
  'globe', 'stack of books', 'microscope', 'light bulb', 'city at night',
  'leaf macro', 'student desk studying', 'ocean waves', 'mountains landscape', 'modern architecture',
  'telescope', 'colored pencils', 'earth from space', 'old library', 'gears machinery',
];

export interface NewsPhoto { slot: number; query: string; url: string | null; credit: string | null; source_url: string | null }

/** The 20 photos. Missing ones are looked up (a few at a time) and saved. Empty list before migration 0015. */
export async function newsPhotos(fill = true): Promise<NewsPhoto[]> {
  const db = admin();
  const { data, error } = await db.from('news_photos').select('slot,query,url,credit,source_url').order('slot');
  if (error) return [];
  const have = new Map((data || []).map((p) => [p.slot as number, p as NewsPhoto]));
  const list: NewsPhoto[] = THEMES.map((q, slot) => have.get(slot) || { slot, query: q, url: null, credit: null, source_url: null });
  if (!fill) return list;
  const missing = list.filter((p) => !p.url).slice(0, 8);
  await Promise.all(missing.map(async (p) => {
    const got = await findPhoto(p.query).catch(() => null);
    if (!got) return;
    Object.assign(p, { url: got.url, credit: got.credit, source_url: got.sourceUrl || null });
    await db.from('news_photos').upsert({ ...p, updated_at: new Date().toISOString() }).then(() => undefined, () => undefined);
  }));
  return list;
}

/** Owner: look up a new photo for one slot from a new search. */
export async function swapNewsPhoto(slot: number, query: string): Promise<NewsPhoto | null> {
  const got = await findPhoto(query).catch(() => null);
  if (!got) return null;
  const row = { slot, query, url: got.url, credit: got.credit, source_url: got.sourceUrl || null };
  const { error } = await admin().from('news_photos').upsert({ ...row, updated_at: new Date().toISOString() });
  return error ? null : row;
}

/** Which photo a message shows: the one picked for it, or the next in turn. */
export const slotFor = (id: number, art: number | null | undefined) => (art != null && art >= 0 && art < 20 ? art : id % 20);
