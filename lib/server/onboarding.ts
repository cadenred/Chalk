import 'server-only';
import { admin } from './supabase';

/**
 * Onboarding state lives on the login itself (Supabase app_metadata, which only the server can write),
 * so it can't depend on a database column or migration being in place. The profile columns from
 * migration 0005 are kept in step when they exist.
 */
export async function setOnboarded(userId: string, done: boolean, study?: string | null) {
  const db = admin();
  const { data, error } = await db.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error(error?.message || 'User not found.');
  const meta = { ...(data.user.app_metadata || {}), onboarded: done, ...(study !== undefined ? { study } : {}) };
  const { error: e2 } = await db.auth.admin.updateUserById(userId, { app_metadata: meta });
  if (e2) throw new Error(e2.message);
  const patch: Record<string, unknown> = { onboarded_at: done ? new Date().toISOString() : null };
  if (study !== undefined) patch.study = study;
  const { error: e3 } = await db.from('profiles').update(patch).eq('id', userId);
  if (e3) console.error('[chalk] profile onboarding columns (migration 0005?):', e3.message);
}
