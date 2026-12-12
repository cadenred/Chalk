import { mode } from '@/lib/server/env';
import { json, readJson, str } from '@/lib/server/http';
import { userClient, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Latest unfinished lesson for "Resume" across devices. */
export async function GET() {
  if (mode !== 'full') return json({ item: null });
  const u = await currentUser();
  if (!u) return json({ item: null });
  const sb = await userClient();
  const { data } = await sb.from('progress').select('lesson_id,title,step,updated_at').not('step', 'is', null).order('updated_at', { ascending: false }).limit(1);
  const r = data?.[0];
  return json({ item: r ? { id: r.lesson_id, title: r.title, step: r.step, at: r.updated_at } : null });
}

export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const u = await currentUser();
  if (!u) return json({ ok: false });
  const b = await readJson(req);
  const step = b?.step === null ? null : Number.isInteger(b?.step) ? (b!.step as number) : null;
  const sb = await userClient();
  await sb.from('progress').upsert({ user_id: u.id, lesson_id: str(b?.id, 80), title: str(b?.title, 120), step, updated_at: new Date().toISOString() });
  return json({ ok: true });
}
