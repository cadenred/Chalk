import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { settle, submitOtp } from '@/lib/server/paystack';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { OtpBody, parseBody } from '@/lib/server/schemas';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Some networks (Telecel) send a voucher code by SMS that has to be entered here. */
export async function POST(req: Request) {
  if (mode !== 'full' || !env.paystackSecret) return fail(503, 'Payments are not set up yet.');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in first.');
  const limited = await rateLimit(req, 'payOtp', LIMITS.payOtp, user.id);
  if (limited) return limited;
  const b = await parseBody(req, OtpBody, 'That code was not accepted.');
  if (b instanceof Response) return b;
  const { reference, otp } = b;
  const { data: row } = await admin().from('payments').select('user_id').eq('reference', reference).maybeSingle();
  if (!row || row.user_id !== user.id) return fail(404, 'Payment not found.');
  const r = await submitOtp(reference, otp);
  const status = String(r.data.status || (r.ok ? 'pending' : 'failed'));
  if (status === 'success') await settle(reference);
  if (!r.ok) return fail(402, String(r.data.gateway_response || r.message || 'That code was not accepted.').slice(0, 200));
  return json({ status, display: r.data.display_text || null });
}
