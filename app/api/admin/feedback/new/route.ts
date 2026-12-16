import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: how many feedback messages came in since they last opened Admin → Feedback and aren't marked done (the gold dot).
 *  The "last opened" time lives on the account (profiles.news_seen_at, unused for owners otherwise), so every device agrees. */
export async function GET() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const { data: p } = await admin().from('profiles').select('news_seen_at').eq('id', o.id).maybeSingle();
  const t = (p?.news_seen_at as string | null) ?? new Date(Date.now() - 7 * 864e5).toISOString();
  const { count, error } = await admin().from('feedback').select('id', { count: 'exact', head: true })
    .gt('created_at', t).eq('done', false).or('kind.neq.rating,up.eq.false'); // thumbs up aren't news
  if (error) return json({ count: 0 });
  return json({ count: count ?? 0 });
}

/** Owner: they opened the feedback screen, so everything so far is seen. */
export async function POST() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  await admin().from('profiles').update({ news_seen_at: new Date().toISOString() }).eq('id', o.id).then(() => undefined, () => undefined);
  return json({ ok: true });
}
