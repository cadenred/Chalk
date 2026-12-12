import { env, mode } from '@/lib/server/env';
import { fail, json, readJson, str } from '@/lib/server/http';
import { submitOtp } from '@/lib/server/paystack';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Some networks (Telecel) send a voucher code by SMS that has to be entered here. */
export async function POST(req: Request) {
  if (mode !== 'full' || !env.paystackSecret) return fail(503, 'Payments are not set up yet.');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in first.');
  const b = await readJson(req);
  const reference = str(b?.reference, 60), otp = str(b?.otp, 12);
  const { data: row } = await admin().from('payments').select('user_id').eq('reference', reference).maybeSingle();
  if (!row || row.user_id !== user.id) return fail(404, 'Payment not found.');
  const r = await submitOtp(reference, otp);
  const status = String(r.data.status || (r.ok ? 'pending' : 'failed'));
  if (status === 'success') await admin().rpc('credit_payment', { p_ref: reference, p_raw: r.data });
  if (!r.ok) return fail(402, String(r.data.gateway_response || r.message || 'That code was not accepted.'));
  return json({ status, display: r.data.display_text || null });
}
