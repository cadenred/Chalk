import { json } from '@/lib/server/http';
import { type Row, usd } from '@/lib/server/costs';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { kindOf, type Kind } from '@/lib/server/people';

export const dynamic = 'force-dynamic';

const DAY = 864e5;
const median = (a: number[]) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);

/**
 * Owner: people (not logins), the funnel and what separates people who come back from people who leave.
 * ?days=7|30|90 picks who counts: people first seen in that window.
 */
export async function GET(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const days = Math.min(365, Math.max(1, Number(new URL(req.url).searchParams.get('days')) || 30));
  const since = Date.now() - days * DAY;
  const db = admin();

  /* ---------- people ---------- */
  const { data: profs } = await db.from('profiles').select('id,email,phone,guest,was_guest,created_at,last_seen').limit(50000)
    .then((r) => (r.error ? db.from('profiles').select('id,email,phone,guest,created_at,last_seen').limit(50000) : r)) as { data: { id: string; email: string | null; phone: string | null; guest?: boolean; was_guest?: boolean; created_at: string; last_seen: string | null }[] | null };
  const { data: made } = await db.from('lessons').select('created_by').not('created_by', 'is', null).limit(100000);
  const nLessons = new Map<string, number>();
  for (const r of made || []) nLessons.set(r.created_by as string, (nLessons.get(r.created_by as string) || 0) + 1);
  const people: Record<Kind, number> = { guest: 0, converted: 0, direct: 0, owner: 0, empty: 0 };
  const newPeople: Record<Kind, number> = { guest: 0, converted: 0, direct: 0, owner: 0, empty: 0 };
  let active7 = 0;
  for (const p of profs || []) {
    const k = kindOf(p, nLessons.get(p.id) || 0);
    people[k]++;
    if (new Date(p.created_at).getTime() >= since) newPeople[k]++;
    if (k !== 'empty' && k !== 'owner' && p.last_seen && Date.now() - new Date(p.last_seen).getTime() < 7 * DAY) active7++;
  }

  /* ---------- funnel (from the visits table, migration 0014) ---------- */
  const { data: vis, error: vErr } = await db.from('visits').select('vid,user_id,kind,lesson_id,ms,at').gte('at', new Date(since).toISOString()).order('at').limit(100000);
  type V = { vid: string; user_id: string | null; kind: string; lesson_id: string | null; ms: number | null; at: string };
  const rows = (vis || []) as V[];
  // one person per phone id, joined across phones once they sign in
  const userOfVid = new Map<string, string>();
  for (const r of rows) if (r.user_id && !userOfVid.has(r.vid)) userOfVid.set(r.vid, r.user_id);
  const key = (r: V) => r.user_id || userOfVid.get(r.vid) || 'v:' + r.vid;
  interface P { first: number; kinds: Set<string>; user: string | null; firstLesson: string | null; wait: number | null; openDays: Set<number> }
  const per = new Map<string, P>();
  for (const r of rows) {
    const k = key(r);
    const t = new Date(r.at).getTime();
    let p = per.get(k);
    if (!p) { p = { first: t, kinds: new Set(), user: null, firstLesson: null, wait: null, openDays: new Set() }; per.set(k, p); }
    p.kinds.add(r.kind);
    p.user = p.user || r.user_id || userOfVid.get(r.vid) || null;
    if (r.kind === 'start' && !p.firstLesson) p.firstLesson = r.lesson_id;
    if (r.kind === 'wait' && p.wait == null && r.ms != null) p.wait = r.ms;
    p.openDays.add(Math.floor((t - p.first) / DAY));
  }
  // paid: anyone among them with a verified payment
  const users = [...new Set([...per.values()].map((p) => p.user).filter(Boolean))] as string[];
  const paidSet = new Set<string>();
  for (let i = 0; i < users.length; i += 500) {
    const { data: pay } = await db.from('payments').select('user_id').eq('status', 'paid').in('user_id', users.slice(i, i + 500));
    for (const x of pay || []) paidSet.add(x.user_id as string);
  }
  const ps = [...per.values()];
  const has = (k: string) => ps.filter((p) => p.kinds.has(k)).length;
  const returned = ps.filter((p) => [...p.openDays].some((d) => d >= 1 && d <= 7)).length;
  const funnel = [
    { key: 'landing', label: 'Saw the website', n: has('landing') },
    { key: 'try', label: 'Tapped Try Creide', n: has('try') },
    { key: 'start', label: 'Started a first lesson', n: has('start') },
    { key: 'done', label: 'Finished a lesson', n: has('done') },
    { key: 'signin', label: 'Signed in with Google', n: has('signin') },
    { key: 'back', label: 'Came back within 7 days', n: returned },
    { key: 'pay', label: 'Paid', n: ps.filter((p) => p.user && paidSet.has(p.user)).length },
  ];

  /* ---------- stayed vs left: people who started a lesson at least 2 days ago ---------- */
  const judged = ps.filter((p) => p.kinds.has('start') && Date.now() - p.first > 2 * DAY);
  const lessonIds = [...new Set(judged.map((p) => p.firstLesson).filter(Boolean))] as string[];
  const lessonInfo = new Map<string, { subject: string | null; status: string; ai: string }>();
  for (let i = 0; i < lessonIds.length; i += 300) {
    const ids = lessonIds.slice(i, i + 300).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
    if (!ids.length) continue;
    const [{ data: ls }, { data: use }] = await Promise.all([
      db.from('lessons').select('id,subject,status').in('id', ids),
      db.from('usage_log').select('lesson_id,provider').in('lesson_id', ids).limit(20000),
    ]);
    const prov = new Map<string, Set<string>>();
    for (const u of use || []) { const s = prov.get(u.lesson_id as string) || new Set(); if (u.provider) s.add(u.provider as string); prov.set(u.lesson_id as string, s); }
    for (const l of ls || []) {
      const s = prov.get(l.id as string) || new Set();
      lessonInfo.set(l.id as string, { subject: l.subject as string | null, status: l.status as string, ai: s.has('claude') ? (s.size > 1 ? 'Both' : 'Claude') : s.has('gemini') ? 'Gemini' : '—' });
    }
  }
  const judgedUsers = [...new Set(judged.map((p) => p.user).filter(Boolean))] as string[];
  const fails = new Set<string>();
  const rating = new Map<string, boolean>();
  for (let i = 0; i < judgedUsers.length; i += 500) {
    const ids = judgedUsers.slice(i, i + 500);
    const [{ data: f }, { data: r }] = await Promise.all([
      db.from('watch_events').select('user_id').eq('kind', 'fail').in('user_id', ids).limit(20000),
      db.from('feedback').select('user_id,up,created_at').eq('kind', 'rating').in('user_id', ids).order('created_at').limit(20000),
    ]);
    for (const x of f || []) fails.add(x.user_id as string);
    for (const x of r || []) if (!rating.has(x.user_id as string) && x.up != null) rating.set(x.user_id as string, !!x.up);
  }
  const group = (list: P[]) => {
    const topics = new Map<string, number>();
    const ai = new Map<string, number>();
    let rated = 0, up = 0;
    for (const p of list) {
      const l = p.firstLesson ? lessonInfo.get(p.firstLesson) : undefined;
      if (l?.subject) topics.set(l.subject, (topics.get(l.subject) || 0) + 1);
      if (l) ai.set(l.ai, (ai.get(l.ai) || 0) + 1);
      if (p.user && rating.has(p.user)) { rated++; if (rating.get(p.user)) up++; }
    }
    const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([name, n]) => ({ name, n }));
    return {
      n: list.length,
      finished: pct(list.filter((p) => p.kinds.has('done')).length, list.length),
      waitMs: median(list.map((p) => p.wait).filter((x): x is number => x != null)),
      errors: pct(list.filter((p) => (p.user && fails.has(p.user)) || (p.firstLesson && lessonInfo.get(p.firstLesson)?.status === 'failed')).length, list.length),
      signedIn: pct(list.filter((p) => p.kinds.has('signin')).length, list.length),
      thumbsUp: rated ? pct(up, rated) : null, rated,
      topics: top(topics), ai: top(ai),
    };
  };
  const stayedList = judged.filter((p) => [...p.openDays].some((d) => d >= 1));
  const leftList = judged.filter((p) => ![...p.openDays].some((d) => d >= 1));

  /* ---------- money and spend ---------- */
  const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
  const [{ data: payRows }, { data: useToday }] = await Promise.all([
    db.from('payments').select('amount_pesewas,paid_at,created_at').eq('status', 'paid').gte('created_at', new Date(Date.now() - 7 * DAY).toISOString()).limit(10000),
    db.from('usage_log').select('lesson_id,kind,provider,model,input_tokens,output_tokens,cached_tokens,thinking_tokens,tts_chars').gte('created_at', dayStart.toISOString()).limit(50000),
  ]);
  let revToday = 0, rev7 = 0;
  for (const p of payRows || []) { const t = new Date((p.paid_at || p.created_at) as string).getTime(); rev7 += p.amount_pesewas as number; if (t >= dayStart.getTime()) revToday += p.amount_pesewas as number; }
  let spendToday = 0;
  for (const r of (useToday || []) as Row[]) spendToday += usd(r);

  return json({
    days,
    people: { total: people.guest + people.converted + people.direct, ...people, active7, newInWindow: newPeople.guest + newPeople.converted + newPeople.direct },
    funnel, funnelReady: !vErr, funnelPeople: ps.length,
    compare: { stayed: group(stayedList), left: group(leftList) },
    money: { revToday: revToday / 100, rev7: rev7 / 100, spendToday },
  });
}
