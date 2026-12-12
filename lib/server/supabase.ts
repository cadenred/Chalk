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

export interface SessionUser { id: string; phone: string | null }

/** The signed-in user, or null. In local mode there are no accounts. */
export async function currentUser(): Promise<SessionUser | null> {
  if (mode !== 'full') return null;
  try {
    const sb = await userClient();
    const { data } = await sb.auth.getUser();
    return data.user ? { id: data.user.id, phone: data.user.phone ?? null } : null;
  } catch {
    return null;
  }
}
