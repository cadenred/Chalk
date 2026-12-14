import { fail, json } from '@/lib/server/http';
import { admin, currentUser, hashId } from '@/lib/server/supabase';
import { readGuestToken } from '@/lib/server/guest-token';

export const dynamic = 'force-dynamic';

/**
 * After a guest signs in to a Google account that already existed: move the guest's lessons, questions
 * and progress to that account, then remove the empty guest login. A linked guest (same id) has nothing to move.
 */
export async function POST(req: Request) {
  const u = await currentUser();
  if (!u) return fail(401, 'Sign in first.');
  const b = (await req.json().catch(() => null)) as { token?: string } | null;
  const gid = readGuestToken(b?.token || '');
  if (!gid) return json({ moved: 0 });
  if (gid === u.id) return json({ moved: 0 });
  // only ever from a guest login
  const { data: g } = await admin().auth.admin.getUserById(gid);
  if (!g?.user?.is_anonymous) return json({ moved: 0 });
  const { data: moved } = await admin().from('lessons').update({ created_by: u.id }).eq('created_by', gid).select('id');
  await admin().from('questions').update({ user_id: u.id }).eq('user_id', gid).then(() => undefined, () => undefined);
  // progress: keep theirs where both have a row for the same lesson
  const { data: prog } = await admin().from('progress').select('*').eq('user_id', gid);
  for (const p of (prog || []) as Record<string, unknown>[]) {
    await admin().from('progress').upsert({ ...p, user_id: u.id }, { onConflict: 'user_id,lesson_id', ignoreDuplicates: true }).then(() => undefined, () => undefined);
  }
  // one person: their guest visits and watching move over, and Admin shows them as a converted guest
  await admin().from('visits').update({ user_id: u.id }).eq('user_id', gid).then(() => undefined, () => undefined);
  await admin().from('watch_events').update({ user_id: u.id, viewer: 'u:' + hashId(u.id) }).eq('user_id', gid).then(() => undefined, () => undefined);
  await admin().from('feedback').update({ user_id: u.id }).eq('user_id', gid).then(() => undefined, () => undefined);
  const { data: had } = await admin().from('profiles').select('guest').eq('id', gid).maybeSingle();
  if (had?.guest || moved?.length) await admin().from('profiles').update({ was_guest: true, converted_at: new Date().toISOString() }).eq('id', u.id).is('converted_at', null).then(() => undefined, () => undefined);
  await admin().auth.admin.deleteUser(gid).then(() => undefined, (e) => console.warn('[chalk] delete guest', e));
  return json({ moved: moved?.length ?? 0 });
}
