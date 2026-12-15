import { json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { friendlyPass } from '@/lib/passnames';

export const dynamic = 'force-dynamic';

const NETWORK: Record<string, string> = { mtn: 'MTN MoMo', vod: 'Telecel Cash', atl: 'AT Money' };

/**
 * Owner: every payment and gift, newest first, plus revenue. Gifts are GH₵0 and never count as revenue.
 * Owner: every payment, newest first, plus revenue. Only payments marked paid count, and a payment is
 * only marked paid after the server checked it with Paystack (see settle() in lib/server/paystack.ts).
 */
export async function GET() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const db = admin();
  const { data: pays, error } = await db.from('payments')
    .select('reference,user_id,amount_pesewas,credits,pass_days,pass_name,provider,status,created_at,paid_at,raw')
    .order('created_at', { ascending: false }).limit(1000);
  if (error) return json({ error: `Could not read payments: ${error.message}` }, 500);
  const ids = [...new Set((pays || []).map((p) => p.user_id).filter(Boolean))] as string[];
  const { data: people } = ids.length ? await db.from('profiles').select('id,name,email').in('id', ids) : { data: [] };
  const who = new Map((people || []).map((p) => [p.id as string, p as { name: string | null; email: string | null }]));

  const now = new Date();
  const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).getTime(); // Ghana is UTC
  const weekStart = Date.now() - 7 * 864e5;
  const rev = { today: 0, week: 0, all: 0, paidCount: 0 };
  const list = (pays || []).map((p) => {
    const raw = (p.raw || {}) as Record<string, unknown>;
    if (p.status === 'paid') {
      const t = new Date(p.paid_at || p.created_at).getTime();
      rev.all += p.amount_pesewas; rev.paidCount++;
      if (t >= weekStart) rev.week += p.amount_pesewas;
      if (t >= dayStart) rev.today += p.amount_pesewas;
    }
    const u = p.user_id ? who.get(p.user_id) : null;
    return {
      reference: p.reference,
      user: u ? (u.name || u.email || 'User') : p.user_id ? 'User' : 'Deleted account',
      email: u?.email ?? null,
      what: (p.pass_days ? friendlyPass(p.pass_name || `${p.pass_days}-day pass`) : `Starter · ${p.credits} lessons`) + (p.provider === 'gift' ? ` · gift${raw.note ? ` (${String(raw.note).slice(0, 60)})` : ''}` : ''),
      ghs: p.amount_pesewas / 100,
      method: p.provider === 'gift' ? 'Gift' : raw.channel === 'card' ? 'Card' : NETWORK[p.provider as string] || 'MoMo',
      // our status, plus Paystack's word for a failure (e.g. abandoned)
      status: p.status === 'gift' || p.status === 'revoked' ? p.status : p.status === 'paid' ? 'success' : p.status === 'failed' ? String(raw.status && raw.status !== 'success' ? raw.status : 'failed') : 'pending',
      at: p.paid_at || p.created_at,
    };
  });
  return json({ payments: list, revenue: { today: rev.today / 100, week: rev.week / 100, all: rev.all / 100, paidCount: rev.paidCount } });
}
