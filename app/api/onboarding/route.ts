import { mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { setOnboarded } from '@/lib/server/onboarding';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { OnboardBody, parseBody } from '@/lib/server/schemas';
import { currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Onboarding finished (or skipped): remember what they study, and don't show it again. */
export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in first.');
  const limited = await rateLimit(req, 'onboard', LIMITS.onboard, user.id);
  if (limited) return limited;
  const b = await parseBody(req, OnboardBody);
  if (b instanceof Response) return b;
  try { await setOnboarded(user.id, true, b.study ?? null); }
  catch (e) { console.error('[chalk] onboarding', e); return fail(500, 'Could not save that.'); }
  return json({ ok: true });
}
