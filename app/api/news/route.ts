import { after } from 'next/server';
import { mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { admin, currentUser } from '@/lib/server/supabase';
import { newsPhotos, slotFor } from '@/lib/server/news-photos';

export const dynamic = 'force-dynamic';

/** Messages from Chalk for this person: to everyone, or to them. Newest first. */
export async function GET() {
  if (mode !== 'full') return json({ news: [], seenAt: null });
  const user = await currentUser({ guests: true });
  const now = new Date().toISOString();
  const photos = await newsPhotos(false);
  if (photos.some((p) => !p.url)) after(() => newsPhotos(true).then(() => undefined, () => undefined)); // fill in missing photos quietly
  const byslot = new Map(photos.filter((p) => p.url).map((p) => [p.slot, p]));
  let q = admin().from('announcements').select('id,title,body,created_at,ends_at,to_user,art')
    .or(`ends_at.is.null,ends_at.gt.${now}`).order('created_at', { ascending: false }).limit(20);
  q = user ? q.or(`to_user.is.null,to_user.eq.${user.id}`) : q.is('to_user', null);
  let { data, error } = await q as { data: Record<string, unknown>[] | null; error: unknown };
  if (error) { // before migration 0015 (no art column)
    let q2 = admin().from('announcements').select('id,title,body,created_at,ends_at,to_user').or(`ends_at.is.null,ends_at.gt.${now}`).order('created_at', { ascending: false }).limit(20);
    q2 = user ? q2.or(`to_user.is.null,to_user.eq.${user.id}`) : q2.is('to_user', null);
    ({ data, error } = await q2 as { data: Record<string, unknown>[] | null; error: unknown });
  }
  if (error) return json({ news: [], seenAt: null });
  let seenAt: string | null = null;
  if (user) {
    const { data: p } = await admin().from('profiles').select('news_seen_at').eq('id', user.id).maybeSingle();
    seenAt = (p?.news_seen_at as string | null) ?? null;
  }
  return json({
    news: (data || []).map(({ to_user, art, ...n }) => {
      const p = byslot.get(slotFor(n.id as number, art as number | null));
      return { ...n, personal: !!to_user, photo: p ? { url: p.url, credit: p.credit, link: p.source_url } : null };
    }),
    seenAt,
  });
}

/** The newest message was shown: don't pop it up again on this person's other phones. */
export async function POST() {
  if (mode !== 'full') return json({ ok: true });
  const user = await currentUser({ guests: true });
  if (user && !user.owner) await admin().from('profiles').update({ news_seen_at: new Date().toISOString() }).eq('id', user.id).then(() => undefined, () => undefined);
  return json({ ok: true });
}
