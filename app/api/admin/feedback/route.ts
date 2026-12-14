import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

const DAYS = 30;
const BUILTIN: Record<string, string> = { about: 'How Chalk works', demo: 'Demo lesson' };
type Ev = { lesson_id: string; viewer: string; step: number | null; kind: string };
type Fb = { id: number; kind: string; viewer: string; lesson_id: string | null; step: number | null; up: boolean | null; reasons: string[]; body: string | null; done: boolean; created_at: string };

/** Owner: what people actually do in lessons (last 30 days), ratings, reports and messages. Worst first. */
export async function GET() {
  const u = await requireOwner();
  if (u instanceof Response) return u;
  const db = admin();
  const since = new Date(Date.now() - DAYS * 864e5).toISOString();
  const [evR, fbR, flagR, lesR, payR] = await Promise.all([
    db.from('watch_events').select('lesson_id,viewer,step,kind').gte('at', since).order('at', { ascending: false }).limit(50000),
    db.from('feedback').select('id,kind,viewer,lesson_id,step,up,reasons,body,done,created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(5000),
    db.from('lessons').select('id,title,query').eq('hidden', true).eq('hidden_reason', 'feedback').limit(200),
    db.from('lessons').select('created_by,created_at').not('created_by', 'is', null).gte('created_at', new Date(Date.now() - 90 * 864e5).toISOString()).order('created_at').limit(50000),
    db.from('payments').select('user_id').eq('status', 'paid').limit(50000),
  ]);
  if (evR.error || fbR.error) return fail(500, 'Run migration 0011_feedback.sql in Supabase first. (' + (evR.error || fbR.error)!.message + ')');
  const evs = (evR.data || []) as Ev[];
  const fbs = (fbR.data || []) as Fb[];

  /* ---- per lesson and per step ---- */
  type L = { viewers: Set<string>; done: Set<string>; last: Map<string, number>; up: number; down: number; reports: number; fails: number; steps: Map<number, { simpler: number; ask: number; explain: number; replay: number; seek: number; drop: number }> };
  const L = new Map<string, L>();
  const lesson = (id: string) => { let x = L.get(id); if (!x) L.set(id, x = { viewers: new Set(), done: new Set(), last: new Map(), up: 0, down: 0, reports: 0, fails: 0, steps: new Map() }); return x; };
  const stepOf = (x: L, s: number) => { let y = x.steps.get(s); if (!y) x.steps.set(s, y = { simpler: 0, ask: 0, explain: 0, replay: 0, seek: 0, drop: 0 }); return y; };
  for (const e of evs) {
    const x = lesson(e.lesson_id);
    x.viewers.add(e.viewer);
    if (e.kind === 'complete') { x.done.add(e.viewer); continue; }
    if (e.step != null && e.step >= 0) x.last.set(e.viewer, Math.max(x.last.get(e.viewer) ?? -1, e.step));
    if (e.kind === 'fail') { x.fails++; continue; }
    if (e.step != null && e.step >= 0 && e.kind !== 'step') stepOf(x, e.step)[e.kind as 'simpler']++;
  }
  for (const f of fbs) {
    if (!f.lesson_id) continue;
    const x = lesson(f.lesson_id);
    if (f.kind === 'rating') f.up ? x.up++ : x.down++;
    if (f.kind === 'report') x.reports++;
  }
  for (const x of L.values()) for (const [v, s] of x.last) if (!x.done.has(v)) stepOf(x, s).drop++;

  const ids = [...L.keys()].filter((id) => /^[0-9a-f-]{36}$/i.test(id));
  const titles = new Map<string, { title: string; hidden: boolean; steps: number | null }>();
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from('lessons').select('id,title,query,hidden,step_count').in('id', ids.slice(i, i + 300));
    for (const r of data || []) titles.set(r.id, { title: r.title || r.query, hidden: !!r.hidden, steps: r.step_count });
  }
  const name = (id: string) => titles.get(id)?.title || BUILTIN[id] || id;

  const lessons = [...L.entries()].map(([id, x]) => {
    let dropStep: number | null = null, most = 0;
    for (const [s, y] of x.steps) if (y.drop > most) { most = y.drop; dropStep = s; }
    let simpler = 0, asks = 0, replays = 0, seeks = 0;
    for (const y of x.steps.values()) { simpler += y.simpler; asks += y.ask + y.explain; replays += y.replay; seeks += y.seek; }
    const viewers = x.viewers.size, completion = viewers ? x.done.size / viewers : 0;
    // worse = more downs and reports, lower completion (only once a few people watched), more failures
    const score = (x.down - x.up) * 3 + x.reports * 3 + x.fails + (viewers >= 3 ? (1 - completion) * 5 : 0);
    return { id, title: name(id), hidden: titles.get(id)?.hidden ?? false, steps: titles.get(id)?.steps ?? null, viewers, completion, dropStep, dropCount: most, simpler, asks, replays, seeks, up: x.up, down: x.down, reports: x.reports, fails: x.fails, score };
  }).sort((a, b) => b.score - a.score || a.completion - b.completion).slice(0, 60);

  const steps = [...L.entries()].flatMap(([id, x]) => [...x.steps.entries()].map(([s, y]) => ({
    lesson: id, title: name(id), step: s, drop: y.drop, simpler: y.simpler, asks: y.ask + y.explain, replays: y.replay, score: y.drop * 2 + y.simpler * 2 + y.ask + y.explain + y.replay,
  }))).filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, 30);

  /* ---- people ---- */
  const firsts = new Map<string, number[]>();
  for (const r of lesR.data || []) { const a = firsts.get(r.created_by) || []; if (a.length < 2) a.push(new Date(r.created_at).getTime()); firsts.set(r.created_by, a); }
  let cohort = 0, kept = 0;
  for (const a of firsts.values()) {
    const back = a.length > 1 && a[1] - a[0] <= 7 * 864e5;
    if (back || Date.now() - a[0] > 7 * 864e5) { cohort++; if (back) kept++; } // only people who had a full week to come back
  }
  const buys = new Map<string, number>();
  for (const p of payR.data || []) buys.set(p.user_id, (buys.get(p.user_id) || 0) + 1);
  const allViewers = new Set(evs.map((e) => e.viewer)), allDone = new Set(evs.filter((e) => e.kind === 'complete').map((e) => e.viewer + '|' + e.lesson_id));
  const starts = new Set(evs.map((e) => e.viewer + '|' + e.lesson_id));
  const ratings = fbs.filter((f) => f.kind === 'rating');

  return json({
    days: DAYS,
    summary: {
      viewers: allViewers.size,
      completion: starts.size ? allDone.size / starts.size : 0,
      up: ratings.filter((r) => r.up).length, down: ratings.filter((r) => r.up === false).length,
      retention: cohort ? kept / cohort : null, cohort,
      buyers: buys.size, repeat: [...buys.values()].filter((n) => n > 1).length,
    },
    lessons, steps,
    flagged: (flagR.data || []).map((r) => ({ id: r.id, title: r.title || r.query })),
    items: fbs.filter((f) => f.kind !== 'rating' || f.up === false || f.body).slice(0, 200).map((f) => ({
      id: f.id, kind: f.kind, lesson: f.lesson_id, title: f.lesson_id ? name(f.lesson_id) : null, step: f.step, up: f.up, reasons: f.reasons, body: f.body, done: f.done, at: f.created_at,
    })),
  });
}

/** restore: bring a lesson that feedback hid back to the library (and stop hiding it again). done: mark a message handled. */
export async function POST(req: Request) {
  const u = await requireOwner();
  if (u instanceof Response) return u;
  const b = (await req.json().catch(() => null)) as { action?: string; lesson?: string; id?: number } | null;
  const db = admin();
  if (b?.action === 'restore' && typeof b.lesson === 'string' && /^[0-9a-f-]{36}$/i.test(b.lesson)) {
    const { error } = await db.from('lessons').update({ hidden: false, hidden_reason: null, feedback_keep: true }).eq('id', b.lesson);
    return error ? fail(500, error.message) : json({ ok: true });
  }
  if (b?.action === 'done' && Number.isInteger(b.id)) {
    const { error } = await db.from('feedback').update({ done: true }).eq('id', b.id!);
    return error ? fail(500, error.message) : json({ ok: true });
  }
  return fail(400, 'Unknown action.');
}
