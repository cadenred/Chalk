import { randomUUID } from 'crypto';
import { PACKS, env, mode } from '@/lib/server/env';
import { fail, json, readJson, str } from '@/lib/server/http';
import { PROVIDERS, chargeMomo, ghPhone } from '@/lib/server/paystack';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Start a MoMo payment for a credit pack. The user approves it on their phone. */
export async function POST(req: Request) {
  if (mode !== 'full' || !env.paystackSecret) return fail(503, 'Payments are not set up yet.', 'no_pay');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in to buy credits.');
  const b = await readJson(req);
  const pack = PACKS[Number(b?.pack)];
  const provider = PROVIDERS[str(b?.provider, 20).toLowerCase()];
  const phone = ghPhone(str(b?.phone, 20));
  if (!pack) return fail(400, 'Pick a pack.');
  if (!provider) return fail(400, 'Pick your network.');
  if (!phone) return fail(400, 'Enter the MoMo number that will approve the payment.');
  const reference = `chalk_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const amount = pack.ghs * 100;
  const { error } = await admin().from('payments').insert({ reference, user_id: user.id, credits: pack.credits, amount_pesewas: amount, provider, phone });
  if (error) { console.error('[chalk] payment row', error); return fail(500, 'Could not start the payment.'); }
  const r = await chargeMomo({
    email: `${user.id.slice(0, 12)}@${process.env.CHALK_RECEIPT_EMAIL_DOMAIN || 'users.chalk.app'}`,
    amountPesewas: amount, reference, phone, provider,
    metadata: { user_id: user.id, credits: pack.credits },
  });
  const status = String(r.data.status || (r.ok ? 'pending' : 'failed'));
  if (!r.ok || status === 'failed') {
    await admin().from('payments').update({ status: 'failed', raw: r.data }).eq('reference', reference);
    return fail(402, String(r.data.gateway_response || r.message || 'The payment was declined.'), 'declined');
  }
  if (status === 'success') await admin().rpc('credit_payment', { p_ref: reference, p_raw: r.data });
  return json({ reference, status, display: r.data.display_text || null });
}
