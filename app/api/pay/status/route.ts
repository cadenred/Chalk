import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { verify } from '@/lib/server/paystack';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Poll a payment. Falls back to asking Paystack directly if the webhook hasn't arrived. */
export async function GET(req: Request) {
  if (mode !== 'full' || !env.paystackSecret) return fail(503, 'Payments are not set up yet.');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in first.');
  const ref = new URL(req.url).searchParams.get('ref') || '';
  const { data: row } = await admin().from('payments').select('user_id,status,credits,created_at').eq('reference', ref).maybeSingle();
  if (!row || row.user_id !== user.id) return fail(404, 'Payment not found.');
  let status = row.status as string;
  if (status === 'pending' && Date.now() - new Date(row.created_at).getTime() > 10_000) {
    const v = await verify(ref);
    const ps = String(v.data.status || '');
    if (ps === 'success') { await admin().rpc('credit_payment', { p_ref: ref, p_raw: v.data }); status = 'paid'; }
    else if (['failed', 'abandoned', 'reversed'].includes(ps) && Date.now() - new Date(row.created_at).getTime() > 60_000) {
      await admin().from('payments').update({ status: 'failed', raw: v.data }).eq('reference', ref).eq('status', 'pending');
      status = 'failed';
    } else if (Date.now() - new Date(row.created_at).getTime() > 240_000) status = 'failed';
  }
  const { data: p } = await admin().from('profiles').select('credits,free_lessons').eq('id', user.id).maybeSingle();
  return json({ status, credits: row.credits, balance: p?.credits ?? 0, freeLessons: p?.free_lessons ?? 0 });
}
