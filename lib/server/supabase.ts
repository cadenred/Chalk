import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { env, mode } from './env';

let _admin: SupabaseClient | null = null;
/** Secret-key client. Server only. Bypasses RLS, so only use it after checking who's asking. */
export function admin(): SupabaseClient {
  if (!_admin) {
    _admin = createClient(env.supabaseUrl, env.supabaseSecret, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return _admin;
}

/** Client acting as the signed-in user, from the auth cookies. */
export async function userClient() {
  const store = await cookies();
  return createServerClient(env.supabaseUrl, env.supabaseKey, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try { list.forEach(({ name, value, options }) => store.set(name, value, options)); } catch { /* called from a server component */ }
      },
    },
  });
}

export interface SessionUser { id: string; phone: string | null; owner: boolean }

/** True if this E.164 number is in OWNER_PHONES. */
export function isOwnerPhone(phone: string | null | undefined) {
  const d = (phone || '').replace(/\D/g, '');
  return !!d && env.ownerPhones.includes(d);
}

/** The signed-in user, or null. In local mode there are no accounts. */
export async function currentUser(): Promise<SessionUser | null> {
  if (mode !== 'full') return null;
  try {
    const sb = await userClient();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    // app_metadata is only writable with the secret key, so users can't change their own phone (or owner status).
    const phone = (data.user.app_metadata?.phone as string | undefined) ?? data.user.phone ?? null;
    return { id: data.user.id, phone, owner: isOwnerPhone(phone) };
  } catch {
    return null;
  }
}
