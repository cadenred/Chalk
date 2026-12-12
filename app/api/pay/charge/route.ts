import { randomUUID } from 'crypto';
import { PLANS, env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { PROVIDERS, chargeMomo, ghPhone, settle } from '@/lib/server/paystack';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { ChargeBody, parseBody } from '@/lib/server/schemas';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Start a MoMo payment for a pass or the Starter pack. The user approves it on their phone. */
export async function POST(req: Request) {
  if (mode !== 'full' || !env.paystackSecret) return fail(503, 'Payments are not set up yet.', 'no_pay');
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in to buy credits.');
  const limited = await rateLimit(req, 'pay', LIMITS.pay, user.id);
  if (limited) return limited;
  const b = await parseBody(req, ChargeBody, 'Pick a plan.');
  if (b instanceof Response) return b;
  // The price always comes from the server's own plan list, never from the browser.
  const plan = PLANS.find((p) => p.id === b.plan);
  const provider = Object.hasOwn(PROVIDERS, b.provider.toLowerCase()) ? PROVIDERS[b.provider.toLowerCase()] : undefined;
  const phone = ghPhone(b.phone);
  if (!plan) return fail(400, 'Pick a plan.');
  if (user.owner) return fail(400, 'Your account is already unlimited.');
  if (!provider) return fail(400, 'Pick your network.');
  if (!phone) return fail(400, 'Enter the MoMo number that will approve the payment.');
  const reference = `chalk_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
  const amount = Math.round(plan.ghs * 100);
  const credits = plan.kind === 'pack' ? plan.lessons ?? 0 : 0;
  const passDays = plan.kind === 'pass' ? plan.days ?? 0 : 0;
  const { error } = await admin().from('payments').insert({ reference, user_id: user.id, credits, pass_days: passDays, pass_name: plan.kind === 'pass' ? plan.name : null, amount_pesewas: amount, provider, phone });
  if (error) { console.error('[chalk] payment row', error); return fail(500, 'Could not start the payment.'); }
  const r = await chargeMomo({
    email: `${user.id.slice(0, 12)}@${process.env.CHALK_RECEIPT_EMAIL_DOMAIN || 'users.chalk.app'}`,
    amountPesewas: amount, reference, phone, provider,
    metadata: { user_id: user.id, plan: plan.name, credits, pass_days: passDays },
  });
  const status = String(r.data.status || (r.ok ? 'pending' : 'failed'));
  if (!r.ok || status === 'failed') {
    await admin().from('payments').update({ status: 'failed', raw: r.data }).eq('reference', reference);
    return fail(402, String(r.data.gateway_response || r.message || 'The payment was declined.').slice(0, 200), 'declined');
  }
  if (status === 'success') await settle(reference);
  return json({ reference, status, display: r.data.display_text || null });
}
