import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { freeLeft } from '@/lib/server/free';
import { env } from '@/lib/server/env';
import { kindOf } from '@/lib/server/people';

export const dynamic = 'force-dynamic';

/** Owner: every user with their plan and how many new lessons they've made. */
export async function GET(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const q = (new URL(req.url).searchParams.get('q') || '').trim().toLowerCase().slice(0, 80);
  const cols = 'id,name,email,phone,avatar_url,created_at,last_seen,free_lessons,credits,pass_until,pass_name';
  let { data: users, error } = await admin().from('profiles').select(cols + ',guest,was_guest,converted_at')
    .order('created_at', { ascending: false }).limit(5000) as { data: Record<string, unknown>[] | null; error: { message: string } | null };
  if (error) ({ data: users, error } = await admin().from('profiles').select(cols).order('created_at', { ascending: false }).limit(5000) as { data: Record<string, unknown>[] | null; error: { message: string } | null });
  if (error) return json({ error: `Could not read users: ${error.message}. Did you run the 0003 migration?` }, 500);
  const { data: made } = await admin().from('lessons').select('created_by').not('created_by', 'is', null).limit(50000);
  const count = new Map<string, number>();
  for (const r of made || []) count.set(r.created_by as string, (count.get(r.created_by as string) || 0) + 1);
  // money actually received (verified paid payments only)
  const { data: paid } = await admin().from('payments').select('user_id,amount_pesewas').eq('status', 'paid').limit(50000);
  const sum = new Map<string, { p: number; n: number }>();
  for (const r of paid || []) { const k = r.user_id as string; const c = sum.get(k) || { p: 0, n: 0 }; c.p += r.amount_pesewas; c.n++; sum.set(k, c); }
  // free_lessons = free new lessons left TODAY (daily allowance, shared per phone)
  const left = await freeLeft((users || []).map((u) => u.id as string));
  // Busy networks (shown, never enforced): new phones signing up from the same hashed IP within a day.
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const { data: claims } = await admin().from('signup_claims').select('user_id,ip,device,created_at').gte('created_at', since).not('ip', 'is', null).limit(50000);
  const net = new Map<string, number>();
  const byIp = new Map<string, { t: number; phone: string; user: string | null }[]>();
  for (const c of claims || []) {
    const arr = byIp.get(c.ip as string) || [];
    arr.push({ t: new Date(c.created_at as string).getTime(), phone: (c.device || c.user_id || '') as string, user: c.user_id as string | null });
    byIp.set(c.ip as string, arr);
  }
  for (const arr of byIp.values()) {
    if (arr.length < env.networkFlag) continue;
    for (const c of arr) {
      if (!c.user) continue;
      const phones = new Set(arr.filter((x) => Math.abs(x.t - c.t) < 864e5).map((x) => x.phone));
      if (phones.size >= env.networkFlag) net.set(c.user, phones.size);
    }
  }
  let list = (users || []).map((u0) => {
    const u = u0 as { id: string; name?: string | null; email: string | null; phone: string | null; free_lessons: number; guest?: boolean; was_guest?: boolean };
    return { ...u, ...u0, kind: kindOf(u, count.get(u.id) || 0), net_signups: net.get(u.id) || 0, free_lessons: left ? left.get(u.id) ?? 0 : u.free_lessons, lessons: count.get(u.id) || 0, paid_pesewas: sum.get(u.id)?.p || 0, paid_count: sum.get(u.id)?.n || 0 };
  }).filter((u) => u.kind !== 'empty'); // guest logins that never started a lesson aren't people yet
  if (q) list = list.filter((u) => `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(q));
  return json({ users: list });
}
