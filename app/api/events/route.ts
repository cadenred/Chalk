import { z } from 'zod';
import { mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { parseBody } from '@/lib/server/schemas';
import { admin, currentUser } from '@/lib/server/supabase';
import { LESSON_ID, viewerOf } from '@/lib/server/feedback';

export const dynamic = 'force-dynamic';

const KINDS = ['step', 'complete', 'simpler', 'ask', 'explain', 'replay', 'seek', 'fail'] as const;
const Body = z.object({
  lesson: z.string().regex(LESSON_ID),
  ev: z.array(z.object({ k: z.enum(KINDS), s: z.number().int().min(-1).max(200).nullable().optional() })).min(1).max(60),
  preview: z.boolean().optional(),
});

/**
 * Quiet watch signals (which step people reach, Simpler taps, questions, replays, seeks, finishes).
 * Sent in small batches by the player. When a lesson is finished, the answer says whether to show the rating.
 */
export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const user = await currentUser({ guests: true });
  const limited = await rateLimit(req, 'events', LIMITS.events, user?.id);
  if (limited) return limited;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  const viewer = viewerOf(req, user);
  if (!viewer) return json({ ok: false });
  // the owner's own watching doesn't count in the numbers (rating shows only when previewing with ?rate=1)
  if (user?.owner) return json({ ok: true, rate: b.ev.some((e) => e.k === 'complete') && !!b.preview });
  const db = admin();
  let ev = b.ev;
  const done = ev.some((e) => e.k === 'complete');
  if (done) {
    // one "complete" per person per lesson
    const { count } = await db.from('watch_events').select('id', { count: 'exact', head: true }).eq('viewer', viewer).eq('lesson_id', b.lesson).eq('kind', 'complete');
    if (count) ev = ev.filter((e) => e.k !== 'complete');
  }
  if (ev.length) {
    const { error } = await db.from('watch_events').insert(ev.map((e) => ({ lesson_id: b.lesson, viewer, user_id: user?.id ?? null, step: e.s ?? null, kind: e.k })));
    if (error) console.warn('[chalk] watch_events', error.message);
  }
  if (!done) return json({ ok: true });
  return json({ ok: true, rate: await shouldRate(viewer, b.lesson, !!user?.owner, !!b.preview) });
}

/** First finished lesson, then every 5th (6th, 11th…), at most once a day, never twice for one lesson. Owner only when previewing. */
async function shouldRate(viewer: string, lesson: string, owner: boolean, preview: boolean) {
  if (owner) return preview;
  const db = admin();
  const [{ count: n }, { count: today }, { count: rated }] = await Promise.all([
    db.from('watch_events').select('id', { count: 'exact', head: true }).eq('viewer', viewer).eq('kind', 'complete'),
    db.from('feedback').select('id', { count: 'exact', head: true }).eq('viewer', viewer).eq('kind', 'rating').gte('created_at', new Date(Date.now() - 864e5).toISOString()),
    db.from('feedback').select('id', { count: 'exact', head: true }).eq('viewer', viewer).eq('kind', 'rating').eq('lesson_id', lesson),
  ]);
  const c = n ?? 0;
  if (today || rated || !c) return false;
  return c === 1 || (c - 1) % 5 === 0;
}
