import { isAboutApp } from '@/lib/demo';
import { fail, json } from '@/lib/server/http';
import { mode } from '@/lib/server/env';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { IntentBody, parseBody } from '@/lib/server/schemas';
import { currentUser } from '@/lib/server/supabase';
import { checkIntent } from '@/lib/server/intent';

export const dynamic = 'force-dynamic';

/** Before a new lesson: is it about the app, is it ambiguous? Free, no lesson used. */
export async function POST(req: Request) {
  const b = await parseBody(req, IntentBody, 'Ask a question first.');
  if (b instanceof Response) return b;
  const q = b.query;
  if (q.length < 2) return fail(400, 'Ask a question first.');
  if (isAboutApp(q)) return json({ about: true });
  // The check costs an AI call: only for signed-in people (in full mode), and rate limited.
  const user = mode === 'full' ? await currentUser({ guests: true }) : null;
  if (mode === 'full' && !user) return json({ clear: true });
  const limited = await rateLimit(req, 'intent', LIMITS.intent, user?.id);
  if (limited) return json({ clear: true });
  const clarify = await checkIntent(q);
  return json(clarify ? { clarify } : { clear: true });
}
