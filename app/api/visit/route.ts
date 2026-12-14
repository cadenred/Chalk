import { z } from 'zod';
import { mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { parseBody } from '@/lib/server/schemas';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

const Body = z.object({
  vid: z.string().regex(/^[a-z0-9]{8,40}$/i),
  k: z.enum(['landing', 'try', 'open', 'start', 'done', 'signin', 'wait']),
  lesson: z.string().max(80).optional(),
  ms: z.number().int().min(0).max(600000).optional(),
});

/** The funnel (landing, Try, first lesson, sign-in, coming back). Never blocks anything; failures are dropped. */
export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const user = await currentUser({ guests: true });
  if (user?.owner) return json({ ok: true }); // the owner's own testing doesn't count
  const limited = await rateLimit(req, 'events', LIMITS.events, user?.id);
  if (limited) return limited;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  const { error } = await admin().from('visits').insert({ vid: b.vid, user_id: user?.id ?? null, kind: b.k, lesson_id: b.lesson ?? null, ms: b.ms ?? null });
  if (error && !/does not exist/.test(error.message)) console.warn('[chalk] visit', error.message);
  return json({ ok: true });
}
