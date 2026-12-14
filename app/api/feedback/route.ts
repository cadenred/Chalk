import { z } from 'zod';
import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { parseBody } from '@/lib/server/schemas';
import { admin, currentUser } from '@/lib/server/supabase';
import { LESSON_ID, RATE_REASONS, REPORT_REASONS, viewerOf } from '@/lib/server/feedback';

export const dynamic = 'force-dynamic';

const REASONS = [...new Set([...RATE_REASONS, ...REPORT_REASONS])] as [string, ...string[]];
const Body = z.object({
  kind: z.enum(['rating', 'report', 'help', 'pass_lapse', 'lesson_fail']),
  lesson: z.string().regex(LESSON_ID).nullable().optional(),
  step: z.number().int().min(-1).max(200).nullable().optional(),
  up: z.boolean().nullable().optional(),
  reasons: z.array(z.enum(REASONS)).max(6).optional(),
  body: z.string().max(1000).optional(),
  dismissed: z.boolean().optional(),
});

/** Ratings, problem reports, Help messages and the one-time questions. Guests and signed-out visitors can send too. */
export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const user = await currentUser({ guests: true });
  const limited = await rateLimit(req, 'feedback', LIMITS.feedback, user?.id);
  if (limited) return limited;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  const viewer = viewerOf(req, user);
  if (!viewer) return fail(400, 'Something went wrong. Try again.');
  const text = (b.body || '').trim();
  if (b.kind === 'rating' && typeof b.up !== 'boolean') return fail(400, 'Pick thumbs up or down.');
  if (b.kind === 'rating' && !b.lesson) return fail(400, 'Which lesson?');
  if ((b.kind === 'report') && !b.lesson) return fail(400, 'Which lesson?');
  if (b.kind === 'help' && !text) return fail(400, 'Write a few words first.');
  if (b.kind === 'pass_lapse' && !user) return fail(401, 'Sign in first.');
  const db = admin();
  // a second rating of the same lesson replaces the first (e.g. thumbs down, then adding reasons)
  if (b.kind === 'rating') await db.from('feedback').delete().eq('viewer', viewer).eq('kind', 'rating').eq('lesson_id', b.lesson!);
  const { error } = await db.from('feedback').insert({
    kind: b.kind, viewer, user_id: user?.id ?? null, lesson_id: b.lesson ?? null, step: b.step ?? null,
    up: b.kind === 'rating' ? b.up : null, reasons: b.reasons ?? [], body: b.dismissed ? null : text || null,
  });
  if (error) { console.warn('[chalk] feedback', error.message); return fail(500, 'Couldn’t send that. Try again in a moment.'); }
  if (b.kind === 'rating' && b.up === false) await maybeHide(b.lesson!);
  return json({ ok: true });
}

/** A library lesson with enough thumbs down, and more downs than ups, leaves the library until the owner looks at it. */
async function maybeHide(id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return; // built-in lessons
  const db = admin();
  const { data: l } = await db.from('lessons').select('hidden,feedback_keep,status').eq('id', id).maybeSingle();
  if (!l || l.hidden || l.feedback_keep || l.status !== 'complete') return;
  const { data: rows } = await db.from('feedback').select('up').eq('kind', 'rating').eq('lesson_id', id);
  const down = (rows || []).filter((r) => r.up === false).length, up = (rows || []).filter((r) => r.up === true).length;
  if (down >= env.hideDowns && down > up) {
    await db.from('lessons').update({ hidden: true, hidden_reason: 'feedback' }).eq('id', id);
    console.log('[chalk] lesson hidden by feedback', id, { down, up });
  }
}
