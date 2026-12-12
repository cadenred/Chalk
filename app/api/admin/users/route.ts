import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: every user with their plan and how many new lessons they've made. */
export async function GET(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const q = (new URL(req.url).searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
  const { data: users, error } = await admin().from('profiles')
    .select('id,name,email,phone,avatar_url,created_at,last_seen,free_lessons,credits,pass_until,pass_name')
    .order('created_at', { ascending: false }).limit(2000);
  if (error) return json({ error: `Could not read users: ${error.message}. Did you run the 0003 migration?` }, 500);
  const { data: made } = await admin().from('lessons').select('created_by').not('created_by', 'is', null).limit(50000);
  const count = new Map<string, number>();
  for (const r of made || []) count.set(r.created_by as string, (count.get(r.created_by as string) || 0) + 1);
  let list = (users || []).map((u) => ({ ...u, lessons: count.get(u.id) || 0 }));
  if (q) list = list.filter((u) => `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(q));
  return json({ users: list });
}
