import { mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { ProgressBody, parseBody } from '@/lib/server/schemas';
import { userClient, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Latest unfinished lesson for "Resume" across devices. */
export async function GET() {
  if (mode !== 'full') return json({ item: null });
  const u = await currentUser({ guests: true });
  if (!u) return json({ item: null });
  const sb = await userClient();
  const { data } = await sb.from('progress').select('lesson_id,title,step,updated_at').not('step', 'is', null).order('updated_at', { ascending: false }).limit(1);
  const r = data?.[0];
  return json({ item: r ? { id: r.lesson_id, title: r.title, step: r.step, at: r.updated_at } : null });
}

export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const u = await currentUser({ guests: true });
  if (!u) return json({ ok: false });
  const limited = await rateLimit(req, 'progress', LIMITS.progress, u.id);
  if (limited) return limited;
  const b = await parseBody(req, ProgressBody);
  if (b instanceof Response) return b;
  // Written as the user (not the secret key), so the database only lets them touch their own row.
  const sb = await userClient();
  const row = { user_id: u.id, lesson_id: b.id, title: b.title, step: b.step, updated_at: new Date().toISOString() };
  // frac (where in the step) and done (finished at least once) come with migration 0012; fall back without them
  const extra = { frac: b.step == null ? null : b.frac ?? 0, ...(b.step == null ? { done: true } : {}) };
  const { error } = await sb.from('progress').upsert({ ...row, ...extra });
  if (error) await sb.from('progress').upsert(row);
  return json({ ok: true });
}
