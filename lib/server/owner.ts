import { mode } from './env';
import { fail } from './http';
import { currentUser, type SessionUser } from './supabase';

/** Every admin API starts here: owners only, checked on the server. */
export async function requireOwner(): Promise<SessionUser | Response> {
  if (mode !== 'full') return fail(400, 'The admin area needs Supabase (full mode).');
  const u = await currentUser();
  if (!u?.owner) return fail(403, 'Owners only.');
  return u;
}
