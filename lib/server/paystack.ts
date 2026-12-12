import 'server-only';
/* Paystack mobile money (Ghana): charge, OTP, verify, webhook signature. */
import { createHmac, timingSafeEqual } from 'crypto';
import { env } from './env';
import { admin } from './supabase';

const API = 'https://api.paystack.co';
export const PROVIDERS: Record<string, string> = { mtn: 'mtn', telecel: 'vod', vod: 'vod', at: 'atl', atl: 'atl' };

async function call(path: string, init?: RequestInit) {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${env.paystackSecret}`, 'content-type': 'application/json', ...(init?.headers || {}) },
    signal: AbortSignal.timeout(20000),
  });
  const j = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: Record<string, unknown> };
  return { ok: res.ok && j.status !== false, message: j.message || '', data: (j.data || {}) as Record<string, unknown> };
}

export function chargeMomo(o: { email: string; amountPesewas: number; reference: string; phone: string; provider: string; metadata: Record<string, unknown> }) {
  return call('/charge', {
    method: 'POST',
    body: JSON.stringify({ email: o.email, amount: o.amountPesewas, currency: 'GHS', reference: o.reference, mobile_money: { phone: o.phone, provider: o.provider }, metadata: o.metadata }),
  });
}
export const submitOtp = (reference: string, otp: string) => call('/charge/submit_otp', { method: 'POST', body: JSON.stringify({ otp, reference }) });
export const verify = (reference: string) => call(`/transaction/verify/${encodeURIComponent(reference)}`);

export function validSignature(raw: string, sig: string | null) {
  if (!sig || !env.paystackSecret) return false;
  const h = createHmac('sha512', env.paystackSecret).update(raw).digest('hex');
  const a = Buffer.from(h), b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Normalise a Ghana number to 0XXXXXXXXX (what Paystack expects for MoMo). */
export function ghPhone(s: string) {
  let d = s.replace(/\D/g, '');
  if (d.startsWith('233')) d = '0' + d.slice(3);
  if (d.length === 9) d = '0' + d;
  return /^0\d{9}$/.test(d) ? d : null;
}

/**
 * Grant a payment only after asking Paystack directly (never trusting what the browser or a
 * forwarded payload says). The database then checks the reference, currency, status and that
 * the amount paid covers the price, and grants it at most once.
 */
export async function settle(reference: string): Promise<{ paid: boolean; status: string; data: Record<string, unknown> }> {
  const v = await verify(reference);
  const status = String(v.data.status || '');
  if (!v.ok || status !== 'success') return { paid: false, status, data: v.data };
  const { error } = await admin().rpc('credit_payment', { p_ref: reference, p_raw: v.data });
  if (error) console.error('[chalk] credit_payment', error.message);
  const { data: row } = await admin().from('payments').select('status').eq('reference', reference).maybeSingle();
  return { paid: row?.status === 'paid', status, data: v.data };
}
