import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: how many feedback messages came in after `since` and haven't been marked done (drives the gold dot). */
export async function GET(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const since = new URL(req.url).searchParams.get('since');
  const t = since && Number.isFinite(Date.parse(since)) ? new Date(since).toISOString() : new Date(Date.now() - 7 * 864e5).toISOString();
  const { count, error } = await admin().from('feedback').select('id', { count: 'exact', head: true })
    .gt('created_at', t).eq('done', false).or('kind.neq.rating,up.eq.false'); // thumbs up aren't news
  if (error) return json({ count: 0 });
  return json({ count: count ?? 0 });
}
