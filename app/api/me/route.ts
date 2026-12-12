import { env, mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (mode !== 'full') return json({ signedIn: false, local: true, freeLessons: null, credits: null });
  const u = await currentUser();
  if (!u) return json({ signedIn: false, freeLessons: env.freeLessons, credits: 0 });
  const { data } = await admin().from('profiles').select('phone,free_lessons,credits').eq('id', u.id).maybeSingle();
  return json({ signedIn: true, phone: data?.phone ?? u.phone, freeLessons: data?.free_lessons ?? 0, credits: data?.credits ?? 0, unlimited: u.owner });
}
