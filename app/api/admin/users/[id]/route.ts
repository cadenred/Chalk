import { fail, json } from '@/lib/server/http';
import { type Row, usd } from '@/lib/server/costs';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { freeLeft } from '@/lib/server/free';
import { KIND_LABEL, kindOf } from '@/lib/server/people';

export const dynamic = 'force-dynamic';

/** Owner: one user's lessons (with real cost), questions and payments. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'Bad user id.');
  const db = admin();
  const [{ data: user }, { data: lessons }, { count: questions }, { data: payments }, { data: usage }] = await Promise.all([
    db.from('profiles').select('id,name,email,phone,avatar_url,created_at,last_seen,free_lessons,credits,pass_until,pass_name').eq('id', id).maybeSingle(),
    db.from('lessons').select('id,title,query,status,charge,created_at,step_count').eq('created_by', id).order('created_at', { ascending: false }).limit(300),
    db.from('questions').select('id', { count: 'exact', head: true }).eq('user_id', id),
    db.from('payments').select('reference,amount_pesewas,credits,pass_days,pass_name,provider,status,created_at,paid_at,raw').eq('user_id', id).order('created_at', { ascending: false }).limit(100),
    db.from('usage_log').select('lesson_id,kind,provider,model,input_tokens,output_tokens,cached_tokens,thinking_tokens,tts_chars').eq('user_id', id).limit(20000),
  ]);
  if (!user) return fail(404, 'User not found.');
  // extras that need later migrations; each is skipped quietly if its table or column isn't there yet
  const [{ data: gx }, { data: visits }, { data: fb }, { data: watched }] = await Promise.all([
    db.from('profiles').select('guest,was_guest,converted_at').eq('id', id).maybeSingle().then((r) => (r.error ? { data: null } : r)),
    db.from('visits').select('kind,at,lesson_id,ms').eq('user_id', id).order('at', { ascending: false }).limit(500).then((r) => (r.error ? { data: [] } : r)),
    db.from('feedback').select('kind,lesson_id,up,reasons,body,created_at').eq('user_id', id).order('created_at', { ascending: false }).limit(100).then((r) => (r.error ? { data: [] } : r)),
    db.from('watch_events').select('lesson_id,kind,at').eq('user_id', id).in('kind', ['complete', 'fail', 'ask', 'simpler']).order('at', { ascending: false }).limit(500).then((r) => (r.error ? { data: [] } : r)),
  ]);
  const days = new Set<string>();
  for (const v of (visits || []) as { at: string }[]) days.add(v.at.slice(0, 10));
  for (const w of (watched || []) as { at: string }[]) days.add(w.at.slice(0, 10));
  const kind = kindOf({ ...(user as { id: string; email: string | null; phone: string | null }), ...(gx || {}) }, (lessons || []).length);
  const left = await freeLeft([id]);
  if (left) user.free_lessons = left.get(id) ?? 0;
  const { data: au } = await db.auth.admin.getUserById(id);
  const onboarded = au?.user?.app_metadata?.onboarded;
  const cost = new Map<string, number>();
  let total = 0;
  for (const r of (usage || []) as Row[]) {
    const c = usd(r);
    total += c;
    if (r.lesson_id) cost.set(r.lesson_id, (cost.get(r.lesson_id) || 0) + c);
  }
  return json({
    user,
    lessons: (lessons || []).map((l) => ({ ...l, usd: cost.get(l.id) ?? 0 })),
    questions: questions ?? 0,
    payments: (payments || []).map(({ raw, ...p }) => ({ ...p, note: p.provider === 'gift' ? ((raw as { note?: string } | null)?.note ?? null) : null })),
    totalUsd: total,
    onboarded: onboarded === true ? true : onboarded === false ? false : null,
    kind, kindLabel: KIND_LABEL[kind], convertedAt: (gx as { converted_at?: string } | null)?.converted_at ?? null,
    activeDays: days.size,
    finished: ((watched || []) as { kind: string }[]).filter((w) => w.kind === 'complete').length,
    fails: ((watched || []) as { kind: string }[]).filter((w) => w.kind === 'fail').length,
    activity: [...((visits || []) as { kind: string; at: string; lesson_id: string | null; ms: number | null }[]).filter((v) => v.kind !== 'wait').map((v) => ({ kind: v.kind, at: v.at, lesson: v.lesson_id })),
      ...((watched || []) as { kind: string; at: string; lesson_id: string }[]).map((w) => ({ kind: w.kind, at: w.at, lesson: w.lesson_id }))]
      .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 120),
    feedback: fb || [],
  });
}
