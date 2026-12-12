import { env, mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { admin, clientIds, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (mode !== 'full') return json({ signedIn: false, local: true, freeLessons: null, credits: null });
  const u = await currentUser();
  if (!u) return json({ signedIn: false, freeLessons: env.signupFree, credits: 0 });
  let { data } = await admin().from('profiles').select('phone,email,free_lessons,credits,free_claimed').eq('id', u.id).maybeSingle();
  if (!data) {
    // the sign-up trigger normally makes this row; make it if it's missing
    await admin().from('profiles').upsert({ id: u.id, phone: u.phone, email: u.email }, { onConflict: 'id' });
    ({ data } = await admin().from('profiles').select('phone,email,free_lessons,credits,free_claimed').eq('id', u.id).maybeSingle());
  }
  // First visit after sign-up: give the free lessons, at most once per device and a few per network a day.
  let welcome: number | undefined;
  if (data && !data.free_claimed && !u.owner) {
    const { ip, device } = clientIds(req);
    const { data: n, error } = await admin().rpc('claim_free_lessons', { p_user: u.id, p_device: device, p_ip: ip, p_free: env.signupFree, p_ip_limit: env.signupsPerIpDay });
    if (error) console.error('[chalk] claim', error);
    else if (typeof n === 'number' && n >= 0) { welcome = n; data.free_lessons = (data.free_lessons ?? 0) + n; }
  }
  return json({
    signedIn: true, phone: data?.phone ?? u.phone, email: u.email ?? data?.email ?? null,
    freeLessons: data?.free_lessons ?? 0, credits: data?.credits ?? 0, unlimited: u.owner, welcome,
  });
}
