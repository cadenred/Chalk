import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createHash } from 'crypto';
import { env, mode } from './env';
import { setUsageUser } from './usage-scope';
import { normEmail } from '../email';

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

export interface SessionUser {
  id: string; phone: string | null; email: string | null; owner: boolean; meta?: { name?: string; avatar?: string }; onboarded?: boolean; study?: string | null;
  /** A guest (Supabase anonymous sign-in) trying Creide without an account. Only returned with { guests: true }. */
  guest?: boolean;
  /** Owner's testing switch in Admin: which AI writes their own lessons. */
  aiMode?: 'auto' | 'gemini' | 'claude';
}

/** True if this E.164 number is in OWNER_PHONES. */
export function isOwnerPhone(phone: string | null | undefined) {
  const d = (phone || '').replace(/\D/g, '');
  return !!d && env.ownerPhones.includes(d);
}

/**
 * The signed-in user, or null. In local mode there are no accounts.
 * Guests (anonymous sign-ins) count as signed out unless the caller asks for them with { guests: true },
 * so every account-only feature (payments, history, Admin, deleting an account) stays closed to them.
 */
export async function currentUser(opts?: { guests?: boolean }): Promise<SessionUser | null> {
  if (mode !== 'full') return null;
  try {
    const sb = await userClient();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    if (data.user.is_anonymous) {
      if (!opts?.guests) return null;
      setUsageUser(data.user.id);
      return { id: data.user.id, phone: null, email: null, owner: false, guest: true };
    }
    setUsageUser(data.user.id);
    // app_metadata is only writable with the secret key, so users can't change their own phone (or owner status).
    const phone = (data.user.app_metadata?.phone as string | undefined) ?? data.user.phone ?? null;
    // Only trust an email that came from Google (providers is set by Supabase, not the user).
    const providers = (data.user.app_metadata?.providers as string[] | undefined) ?? [data.user.app_metadata?.provider as string];
    const email = providers.includes('google') && data.user.email ? data.user.email.toLowerCase() : null;
    const owner = isOwnerPhone(phone) || (!!email && env.ownerEmails.includes(normEmail(email)));
    // Phone + password accounts are owner-only now: older phone accounts count as signed out.
    if (!owner && (data.user.email || '').endsWith('@phone.chalk.app')) return null;
    const um = (data.user.user_metadata || {}) as Record<string, unknown>;
    const nm = String(um.full_name || um.name || '').slice(0, 120) || undefined;
    const av = String(um.avatar_url || um.picture || '').slice(0, 500) || undefined;
    const am = (data.user.app_metadata || {}) as Record<string, unknown>;
    const aiMode = owner && ['gemini', 'claude'].includes(String(am.ai_mode)) ? (am.ai_mode as 'gemini' | 'claude') : 'auto';
    return { id: data.user.id, phone, email, owner, aiMode, meta: { name: nm, avatar: av }, onboarded: am.onboarded === true ? true : am.onboarded === false ? false : undefined, study: typeof am.study === 'string' ? am.study : null };
  } catch {
    return null;
  }
}

/** Salted hash, so raw IPs and device ids are never stored. */
export function hashId(v: string) {
  if (!v) return '';
  return createHash('sha256').update(`chalk|${env.supabaseSecret}|${v}`).digest('hex').slice(0, 32);
}

/** The caller's IP (Vercel sets x-forwarded-for) and device cookie, hashed. */
export function clientIds(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || req.headers.get('x-real-ip') || '';
  const m = /(?:^|;\s*)chalk_dev=([A-Za-z0-9-]{8,64})/.exec(req.headers.get('cookie') || '');
  return { ip: hashId(ip), device: hashId(m?.[1] || '') };
}
