import 'server-only';
import { env } from './env';
import { admin } from './supabase';

/** The built-in message pictures (Dylan's set, in public/news). Messages take turns through them. */
export const BUILTIN = Array.from({ length: 17 }, (_, i) => `/news/${i + 1}.webp`);

export interface NewsImage { id: number | null; url: string; builtin: boolean }

/** Every picture a message can use: the built-in set, then uploads (newest first). */
export async function newsImages(): Promise<NewsImage[]> {
  const { data } = await admin().from('news_images').select('id,url').order('created_at', { ascending: false }).limit(300)
    .then((r) => (r.error ? { data: [] } : r));
  return [...BUILTIN.map((url) => ({ id: null, url, builtin: true })), ...((data || []) as { id: number; url: string }[]).map((r) => ({ id: r.id, url: r.url, builtin: false }))];
}

/** The picture a message shows: the one picked for it, or the next built-in one in turn. */
export const imageFor = (id: number, image: string | null | undefined) => image || BUILTIN[id % BUILTIN.length];

/** Only our own pictures: the built-in set or this project's storage folder. */
export function ownImage(url: string) {
  if (BUILTIN.includes(url)) return true;
  const base = env.supabaseUrl.replace(/\/$/, '');
  return !!base && url.startsWith(`${base}/storage/v1/object/public/news-images/`);
}
