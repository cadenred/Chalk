import { mode } from '@/lib/server/env';
import { settle, validSignature } from '@/lib/server/paystack';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Paystack webhook. Set this URL in the Paystack dashboard: https://<your-domain>/api/pay/webhook */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get('x-paystack-signature'))) return new Response('bad signature', { status: 401 });
  if (mode !== 'full') return new Response('ok');
  let ev: { event?: string; data?: { reference?: string; status?: string } };
  try { ev = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }
  const ref = ev.data?.reference;
  if (ref && ev.event === 'charge.success' && ev.data?.status === 'success') {
    // signature is valid, but still confirm with Paystack before granting anything
    await settle(ref);
  } else if (ref && ev.event === 'charge.failed') {
    await admin().from('payments').update({ status: 'failed', raw: ev.data }).eq('reference', ref).eq('status', 'pending');
  }
  return new Response('ok');
}
