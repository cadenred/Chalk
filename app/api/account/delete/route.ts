import { mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { DeleteBody, parseBody } from '@/lib/server/schemas';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/**
 * Delete the signed-in account for good. Removes the login, profile, progress and questions.
 * Payments stay for accounting with the phone number and Paystack details stripped;
 * usage costs and library lessons stay, unlinked (see migration 0006).
 */
export async function POST(req: Request) {
  if (mode !== 'full') return fail(400, 'There are no accounts in local mode.');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in first.');
  if (user.owner) return fail(403, "Owner accounts can't be deleted from the app.", 'owner');
  const limited = await rateLimit(req, 'deleteAccount', LIMITS.deleteAccount, user.id);
  if (limited) return limited;
  const b = await parseBody(req, DeleteBody, 'Type DELETE to confirm.');
  if (b instanceof Response) return b;

  const db = admin();
  // keep only what accounting needs on each payment
  const { data: pays } = await db.from('payments').select('reference,raw').eq('user_id', user.id);
  for (const p of pays || []) {
    const r = (p.raw || {}) as Record<string, unknown>;
    const keep = { reference: r.reference ?? p.reference, amount: r.amount ?? null, currency: r.currency ?? null, status: r.status ?? null, paid_at: r.paid_at ?? null, channel: r.channel ?? null };
    await db.from('payments').update({ phone: null, raw: keep }).eq('reference', p.reference);
  }
  await Promise.all([
    db.from('progress').delete().eq('user_id', user.id),
    db.from('questions').delete().eq('user_id', user.id),
  ]);
  const { error } = await db.auth.admin.deleteUser(user.id);
  if (error) {
    console.error('[chalk] delete account', error.message);
    return fail(500, 'Could not delete the account. Run migration 0006, then try again.');
  }
  // the profile row goes with the login (on delete cascade); make sure
  await db.from('profiles').delete().eq('id', user.id);
  return json({ ok: true });
}
