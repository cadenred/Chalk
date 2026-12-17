import { env, mode } from '@/lib/server/env';
import { friendlyPass, passLabel } from '@/lib/passnames';
import { json } from '@/lib/server/http';
import { admin, clientIds, currentUser } from '@/lib/server/supabase';
import { freeLeft } from '@/lib/server/free';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  if (mode !== 'full') return json({ signedIn: false, local: true, freeLessons: null, credits: null, adminOff: 'local' });
  const u = await currentUser({ guests: true });
  // Signed out, or a guest: whether this phone still has today's guest lesson.
  if (!u || u.guest) return json({ signedIn: false, guest: !!u?.guest, guestLeft: env.guestOn ? await guestLeft(req) : 0, freeLessons: env.freePerDay, credits: 0 });
  // study/onboarded_at come from migration 0005; if it hasn't been run yet, read without them.
  const COLS = 'phone,email,free_lessons,credits,free_claimed,pass_until,pass_name';
  type Prof = { phone: string | null; email: string | null; free_lessons: number | null; credits: number | null; free_claimed: boolean | null; pass_until: string | null; pass_name: string | null; study?: string | null; onboarded_at?: string | null };
  let missing0005 = false;
  const read = async (): Promise<Prof | null> => {
    const r = await admin().from('profiles').select(COLS + ',study,onboarded_at').eq('id', u.id).maybeSingle();
    if (!r.error) return r.data as unknown as Prof | null;
    console.error('[chalk] profile read without onboarding columns (run migration 0005):', r.error.message);
    const r2 = await admin().from('profiles').select(COLS).eq('id', u.id).maybeSingle();
    missing0005 = true;
    return r2.data ? (r2.data as unknown as Prof) : null;
  };
  let data = await read();
  if (!data) {
    // the sign-up trigger normally makes this row; make it if it's missing
    await admin().from('profiles').upsert({ id: u.id, phone: u.phone, email: u.email }, { onConflict: 'id' });
    data = await read();
  }
  // First visit after sign-up: link the account to its phone's daily free allowance (shared by every account on that phone).
  let welcome: number | undefined;
  if (data && !data.free_claimed && !u.owner) {
    const { ip, device } = clientIds(req);
    const { data: n, error } = await admin().rpc('claim_free_lessons', { p_user: u.id, p_device: device, p_ip: ip, p_free: env.freePerDay, p_ip_limit: env.signupsPerIpDay });
    if (error) console.error('[chalk] claim', error);
    else if (typeof n === 'number' && n >= 0) welcome = n;
  }
  // A guest who just signed in with Google is a full account now (ignored if migration 0010 isn't run).
  // Admin counts them as one person who started as a guest (was_guest needs migration 0014; falls back without it).
  admin().from('profiles').update({ guest: false, was_guest: true, converted_at: new Date().toISOString() }).eq('id', u.id).eq('guest', true)
    .then(({ error }) => { if (error) return admin().from('profiles').update({ guest: false }).eq('id', u.id).eq('guest', true); }).then(() => undefined, () => undefined);
  // Keep the owner's user list fresh: name and photo from Google, and when they were last here.
  const meta = u.meta || {};
  admin().from('profiles').update({ last_seen: new Date().toISOString(), ...(meta.name ? { name: meta.name } : {}), ...(meta.avatar ? { avatar_url: meta.avatar } : {}), ...(u.email ? { email: u.email } : {}) }).eq('id', u.id).then(() => undefined, () => undefined);
  // Free new lessons left today (null = migration 0009 not run yet: fall back to the old balance).
  const left = u.owner ? null : (await freeLeft([u.id]))?.get(u.id);
  const pass = data?.pass_until && new Date(data.pass_until).getTime() > Date.now() ? { name: friendlyPass(data.pass_name), label: passLabel(data.pass_name), until: data.pass_until } : null;
  // Pass ended in the last 30 days and wasn't renewed: ask once what would make Creide worth it.
  let askPass = false;
  const ended = data?.pass_until ? new Date(data.pass_until).getTime() : 0;
  if (!u.owner && !pass && ended && Date.now() - ended < 30 * 864e5) {
    const { count, error } = await admin().from('feedback').select('id', { count: 'exact', head: true }).eq('user_id', u.id).eq('kind', 'pass_lapse').gte('created_at', data!.pass_until!);
    askPass = !error && !count;
  }
  return json({
    signedIn: true, pass, askPass, phone: data?.phone ?? u.phone, email: u.email ?? data?.email ?? null,
    freeLessons: left ?? data?.free_lessons ?? 0, freePerDay: env.freePerDay, credits: data?.credits ?? 0, unlimited: u.owner, welcome,
    name: meta.name ?? null, avatar: meta.avatar ?? null, aiMode: u.owner ? u.aiMode : undefined,
    // Onboarding shows once, after the first sign-in.
    // On the login (app_metadata) first; an explicit reset (false) wins over an old profile date.
    onboard: u.onboarded === true ? false : u.onboarded === false ? true : !data?.onboarded_at,
    study: u.study ?? data?.study ?? null,
    setupWarn: u.owner && missing0005 ? 'The database is missing migration 0005_onboarding.sql.' : u.owner && !(await freeLeft([u.id])) ? 'The database is missing migration 0009_free_daily.sql.' : null,
    // Setup hint for the Account screen: nobody is an owner because no owner is configured at all.
    adminOff: !u.owner && !env.ownerEmails.length && !env.ownerPhones.length ? 'no_owners' : null,
  });
}

/** 1 if this phone hasn't used today's guest lesson (or any free lesson) yet, else 0. */
async function guestLeft(req: Request) {
  const { device } = clientIds(req);
  if (!device) return 1;
  const day = new Date().toISOString().slice(0, 10);
  const { data, error } = await admin().from('free_daily').select('used').eq('key', 'd:' + device).eq('day', day).maybeSingle();
  if (error) return 1;
  return (data?.used ?? 0) >= 1 ? 0 : 1;
}
