import 'server-only';
/* Using one of a learner's lessons: free first, then a pass, then credits. Guests use their phone's one guest lesson. */
import { env, fairUseDay } from './env';
import { fail, json } from './http';
import { admin, clientIds, type SessionUser } from './supabase';

export const today = () => new Date().toISOString().slice(0, 10);

export const guestLimit = (why?: string) => json({ error: `Sign in to keep going. You get ${env.freePerDay} free lesson${env.freePerDay === 1 ? '' : 's'} every day.`, code: 'guest_limit', why: why ?? null }, 402);

/** Returns what was used ('free' | 'pass' | 'credit'), or a Response to send back when nothing is left. Owners use nothing (null). */
export async function useOne(user: SessionUser, req: Request): Promise<string | null | Response> {
  if (user.owner) return null;
  if (user.guest) {
    if (!env.guestOn) return fail(401, 'Sign in to start a new lesson.');
    const { ip, device } = clientIds(req);
    const { data: g, error } = await admin().rpc('use_guest_lesson', { p_user: user.id, p_device: device, p_ip: ip, p_ip_cap: env.guestPerIpDay });
    if (error) { console.error('[chalk] guest lesson (run migration 0010_guest.sql?)', error.message); return fail(401, 'Sign in to start a new lesson.'); }
    return g === 'free' ? 'free' : guestLimit(g === 'network' ? 'A lot of people are trying Creide on your network today.' : 'This phone has already had its free lesson today.');
  }
  const { data: charge, error } = await admin().rpc('use_lesson', { p_user: user.id, p_cap: fairUseDay, p_free: env.freePerDay });
  if (error) { console.error('[chalk] spend', error); return fail(500, 'Could not check your balance.'); }
  if (charge === 'cap') return fail(429, `You've made ${fairUseDay} lessons today. More tomorrow, and the library is always free.`, 'daily');
  if (!charge) return fail(402, `You've used today's free lessons. They refill at midnight, or a pass gives you up to ${fairUseDay} lessons a day.`);
  return charge as string;
}

export async function refundOne(userId: string, kind: string | null) {
  if (kind) await admin().rpc('refund_lesson', { p_user: userId, p_kind: kind }).then(() => undefined, () => undefined);
}

/** True when this is the person's first lesson of the day (Ghana midnight = UTC midnight); failed starts don't count. */
export async function isFirstEver(userId: string, exceptId: string) {
  const { count, error } = await admin().from('lessons').select('id', { count: 'exact', head: true }).eq('created_by', userId).neq('id', exceptId).neq('status', 'failed').gte('created_at', `${today()}T00:00:00Z`);
  return !error && !count;
}
