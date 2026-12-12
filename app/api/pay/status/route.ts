import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { settle } from '@/lib/server/paystack';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { admin, currentUser } from '@/lib/server/supabase';
import { freeLeft } from '@/lib/server/free';

export const dynamic = 'force-dynamic';

/** Poll a payment. Falls back to asking Paystack directly if the webhook hasn't arrived. */
export async function GET(req: Request) {
  if (mode !== 'full' || !env.paystackSecret) return fail(503, 'Payments are not set up yet.');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in first.');
  const limited = await rateLimit(req, 'payStatus', LIMITS.payStatus, user.id);
  if (limited) return limited;
  const ref = new URL(req.url).searchParams.get('ref') || '';
  if (!/^chalk_[a-f0-9]{20}$/.test(ref)) return fail(404, 'Payment not found.');
  const { data: row } = await admin().from('payments').select('user_id,status,credits,pass_days,pass_name,created_at').eq('reference', ref).maybeSingle();
  if (!row || row.user_id !== user.id) return fail(404, 'Payment not found.');
  let status = row.status as string;
  if (status === 'pending' && Date.now() - new Date(row.created_at).getTime() > 10_000) {
    const v = await settle(ref);
    const ps = v.status;
    if (v.paid) status = 'paid';
    else if (['failed', 'abandoned', 'reversed'].includes(ps) && Date.now() - new Date(row.created_at).getTime() > 60_000) {
      await admin().from('payments').update({ status: 'failed', raw: v.data }).eq('reference', ref).eq('status', 'pending');
      status = 'failed';
    } else if (Date.now() - new Date(row.created_at).getTime() > 240_000) status = 'failed';
  }
  const { data: p } = await admin().from('profiles').select('credits,pass_until').eq('id', user.id).maybeSingle();
  return json({ status, credits: row.credits, passName: row.pass_days ? row.pass_name : null, passUntil: p?.pass_until ?? null, balance: p?.credits ?? 0, freeLessons: (await freeLeft([user.id]))?.get(user.id) ?? 0 });
}
