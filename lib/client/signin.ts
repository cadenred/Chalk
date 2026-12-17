'use client';
import type { SupabaseClient } from '@supabase/supabase-js';

export const ADOPT_KEY = 'chalk_guest_adopt';

/**
 * Google sign-in from anywhere in the app. A guest keeps their lesson and progress: their guest
 * account is linked to Google (same user id). If that Google account already has a Creide account,
 * Google sign-in happens normally and a signed token moves the guest's lesson across afterwards.
 * Returns an error message, or null when the browser is on its way to Google.
 */
export async function googleSignIn(sb: SupabaseClient, next: string, guest?: boolean): Promise<string | null> {
  const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const redirectTo = `${location.origin}/auth/callback?next=${encodeURIComponent(safe)}`;
  const queryParams = { prompt: 'select_account' };
  if (guest) {
    try {
      const r = await fetch('/api/guest/token', { cache: 'no-store' });
      const j = await r.json();
      if (j.token) localStorage.setItem(ADOPT_KEY, j.token);
    } catch { /* the lesson just stays with the guest */ }
    const { error } = await sb.auth.linkIdentity({ provider: 'google', options: { redirectTo, queryParams } });
    if (!error) return null;
    console.warn('[chalk] link identity', error.message);
  }
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, queryParams } });
  return error ? error.message : null;
}
