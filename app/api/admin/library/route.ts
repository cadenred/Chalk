import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: all lessons, newest first, with who made them. Search by title or question. */
export async function GET(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const q = (new URL(req.url).searchParams.get('q') || '').trim().slice(0, 80).replace(/[%,()]/g, ' ');
  const base = (cols: string) => {
    let sel = admin().from('lessons').select(cols).order('created_at', { ascending: false }).limit(300);
    if (q) sel = sel.or(`title.ilike.%${q}%,query.ilike.%${q}%`);
    return sel;
  };
  const COLS = 'id,title,query,subject,status,plays,step_count,created_at,created_by,charge';
  // hidden/error come from migration 0008; read without them if it hasn't been run
  let r = await base(COLS + ',hidden,hidden_reason,error');
  if (r.error) r = await base(COLS);
  const { data: rows, error } = r;
  const data = (rows || []) as unknown as { id: string; status: string; created_at: string; created_by: string | null; step_count: number | null; hidden?: boolean }[];
  if (error) return json({ error: error.message }, 500);
  const ids = [...new Set((data || []).map((l) => l.created_by).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await admin().from('profiles').select('id,name,email').in('id', ids) : { data: [] };
  const who = new Map((people || []).map((p) => [p.id, p.name || p.email || 'Someone']));
  // How far each lesson really got, and when it last moved.
  const live = data.filter((l) => l.status !== 'complete').map((l) => l.id);
  const { data: steps } = live.length ? await admin().from('lesson_steps').select('lesson_id,status,started_at').in('lesson_id', live) : { data: [] };
  const prog = new Map<string, { ready: number; last: number }>();
  for (const s of steps || []) {
    const c = prog.get(s.lesson_id) || { ready: 0, last: 0 };
    if (s.status === 'ready') c.ready++;
    c.last = Math.max(c.last, new Date(s.started_at).getTime());
    prog.set(s.lesson_id, c);
  }
  // Which AI wrote each lesson (the backup takes over for pass holders when the main one is busy).
  const lids = data.map((l) => l.id);
  const { data: use } = lids.length ? await admin().from('usage_log').select('lesson_id,provider').eq('kind', 'lesson').in('lesson_id', lids) : { data: [] };
  const ai = new Map<string, Set<string>>();
  for (const u of (use || []) as { lesson_id: string; provider: string }[]) { const set = ai.get(u.lesson_id) || new Set<string>(); set.add(u.provider); ai.set(u.lesson_id, set); }
  const aiName = (id: string) => { const set = ai.get(id); if (!set?.size) return null; const g = set.has('gemini'), c = set.has('claude'); return g && c ? 'Gemini, then Claude backup' : c ? 'Claude' : g ? 'Gemini' : [...set].join(', '); };
  return json({ lessons: data.map((l) => {
    const p = prog.get(l.id);
    const last = Math.max(p?.last || 0, new Date(l.created_at).getTime());
    // "writing" only while someone is actually watching it get written; abandoned ones are "unfinished"
    const state = l.status === 'generating' ? (Date.now() - last < 15 * 60_000 ? 'writing' : 'unfinished') : l.status;
    return { ...l, ai: aiName(l.id), state, written: l.status === 'complete' ? l.step_count ?? 0 : p?.ready ?? 0, by: l.created_by ? who.get(l.created_by) ?? 'Someone' : null };
  }) });
}
