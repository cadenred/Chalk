import { json } from '@/lib/server/http';
import { currentUser } from '@/lib/server/supabase';
import { guestToken } from '@/lib/server/guest-token';

export const dynamic = 'force-dynamic';

/** For a guest about to sign in with Google: a signed note of their guest id (moves their lesson across). */
export async function GET() {
  const u = await currentUser({ guests: true });
  if (!u?.guest) return json({ token: null });
  return json({ token: guestToken(u.id) });
}
