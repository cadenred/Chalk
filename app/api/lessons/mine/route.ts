import { mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { admin, currentUser } from '@/lib/server/supabase';
import { DEMO } from '@/lib/demo';
import { plainQuery } from '@/lib/solve';

export const dynamic = 'force-dynamic';

const STATIC_T: Record<string, { title: string; steps: number }> = { demo: { title: DEMO.outline.title, steps: DEMO.steps.length } };

/** My lessons: everything I started or watched, newest first. In progress = I stopped part way. */
export async function GET() {
  if (mode !== 'full') return json({ items: [], local: true });
  const u = await currentUser({ guests: true });
  if (!u) return json({ items: [], signedOut: true });
  const db = admin();
  const [pr, own] = await Promise.all([
    db.from('progress').select('*').eq('user_id', u.id).order('updated_at', { ascending: false }).limit(300),
    db.from('lessons').select('id,slug,title,query,status,step_count,created_at,hidden_reason').eq('created_by', u.id).order('created_at', { ascending: false }).limit(300),
  ]);
  const prog = (pr.data || []) as { lesson_id: string; title: string | null; step: number | null; frac?: number | null; done?: boolean; updated_at: string }[];
  type L = { id: string; slug: string | null; title: string | null; query: string; status: string; step_count: number | null; created_at: string; hidden_reason?: string | null };
  const lessons = new Map<string, L>();
  for (const l of (own.data || []) as L[]) { lessons.set(l.id, l); if (l.slug) lessons.set(l.slug, l); }
  // lessons I watched but didn't make
  const missing = prog.map((p) => p.lesson_id).filter((k) => !lessons.has(k) && !STATIC_T[k]);
  const uu = missing.filter((k) => /^[0-9a-f-]{36}$/i.test(k)), slugs = missing.filter((k) => !/^[0-9a-f-]{36}$/i.test(k));
  const [a, b] = await Promise.all([
    uu.length ? db.from('lessons').select('id,slug,title,query,status,step_count,created_at').in('id', uu) : Promise.resolve({ data: [] }),
    slugs.length ? db.from('lessons').select('id,slug,title,query,status,step_count,created_at').in('slug', slugs) : Promise.resolve({ data: [] }),
  ]);
  for (const l of [...((a.data || []) as L[]), ...((b.data || []) as L[])]) { lessons.set(l.id, l); if (l.slug) lessons.set(l.slug, l); }

  const seen = new Set<string>();
  const items: { id: string; title: string; step: number | null; frac: number; steps: number | null; done: boolean; open: boolean; writing: boolean; mine: boolean; at: string }[] = [];
  for (const p of prog) {
    const l = lessons.get(p.lesson_id), st = STATIC_T[p.lesson_id];
    const key = l?.id ?? p.lesson_id;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      id: l ? l.slug || l.id : p.lesson_id, title: l?.title || st?.title || p.title || (l?.query ? plainQuery(l.query) : '') || 'Lesson', step: p.step, frac: p.frac ?? 0,
      steps: l?.step_count ?? st?.steps ?? null, done: !!p.done && p.step == null, open: p.step != null, writing: l?.status === 'generating', mine: !!l && own.data?.some((o) => o.id === l.id) === true, at: p.updated_at,
    });
  }
  // made but never opened past the start (or the progress row is missing)
  for (const l of (own.data || []) as L[]) {
    if (seen.has(l.id) || l.status === 'failed') continue;
    seen.add(l.id);
    items.push({ id: l.slug || l.id, title: l.title || plainQuery(l.query), step: 0, frac: 0, steps: l.step_count, done: false, open: true, writing: l.status === 'generating', mine: true, at: l.created_at });
  }
  items.sort((x, y) => (y.at > x.at ? 1 : -1));
  return json({ items });
}
