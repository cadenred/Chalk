import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { freeLeft } from '@/lib/server/free';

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
  // money actually received (verified paid payments only)
  const { data: paid } = await admin().from('payments').select('user_id,amount_pesewas').eq('status', 'paid').limit(50000);
  const sum = new Map<string, { p: number; n: number }>();
  for (const r of paid || []) { const k = r.user_id as string; const c = sum.get(k) || { p: 0, n: 0 }; c.p += r.amount_pesewas; c.n++; sum.set(k, c); }
  // free_lessons = free new lessons left TODAY (daily allowance, shared per phone)
  const left = await freeLeft((users || []).map((u) => u.id));
  let list = (users || []).map((u) => ({ ...u, free_lessons: left ? left.get(u.id) ?? 0 : u.free_lessons, lessons: count.get(u.id) || 0, paid_pesewas: sum.get(u.id)?.p || 0, paid_count: sum.get(u.id)?.n || 0 }));
  if (q) list = list.filter((u) => `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(q));
  return json({ users: list });
}
