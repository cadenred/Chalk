import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: all lessons, newest first, with who made them. Search by title or question. */
export async function GET(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const q = (new URL(req.url).searchParams.get('q') || '').trim().slice(0, 80).replace(/[%,()]/g, ' ');
  let sel = admin().from('lessons').select('id,title,query,subject,status,plays,step_count,created_at,created_by').order('created_at', { ascending: false }).limit(300);
  if (q) sel = sel.or(`title.ilike.%${q}%,query.ilike.%${q}%`);
  const { data, error } = await sel;
  if (error) return json({ error: error.message }, 500);
  const ids = [...new Set((data || []).map((l) => l.created_by).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await admin().from('profiles').select('id,name,email').in('id', ids) : { data: [] };
  const who = new Map((people || []).map((p) => [p.id, p.name || p.email || 'Someone']));
  return json({ lessons: (data || []).map((l) => ({ ...l, by: l.created_by ? who.get(l.created_by) ?? 'Someone' : null })) });
}
