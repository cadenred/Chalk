import { NextResponse } from 'next/server';
import { mode } from '@/lib/server/env';
import { admin, userClient } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Google sends people back here. Swap the one-time code for a session cookie, then go on. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  const nx = url.searchParams.get('next') || '/';
  const next = nx.startsWith('/') && !nx.startsWith('//') ? nx : '/';
  const back = (path: string) => NextResponse.redirect(new URL(path, url.origin));
  if (mode !== 'full') return back('/');
  const err = url.searchParams.get('error_description') || url.searchParams.get('error');
  // A guest tried to link a Google account that already has Creide: sign in to that account instead
  // (Home does it at once), and the guest's lesson moves across afterwards.
  if (err && (url.searchParams.get('error_code') === 'identity_already_exists' || /already (linked|exists|registered)/i.test(err))) return back(`/?relink=1&next=${encodeURIComponent(next)}`);
  if (err) return back(`/login?err=${encodeURIComponent(err.slice(0, 160))}&next=${encodeURIComponent(next)}`);
  if (!code) return back(`/login?next=${encodeURIComponent(next)}`);
  const sb = await userClient();
  const { data, error } = await sb.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('[chalk] google callback', error.message);
    return back(`/login?err=${encodeURIComponent('Google sign-in did not finish. Try again.')}&next=${encodeURIComponent(next)}`);
  }
  // First time on this account (never finished or skipped onboarding): onboarding, not Home.
  const u = data.user;
  // Their question (if they signed in from the search bar) rides along to the last onboarding screen.
  if (u && !(await onboarded(u.id, u.app_metadata?.onboarded))) {
    const q = new URL(next, url.origin).searchParams.get('q');
    return back('/welcome' + (q ? '?q=' + encodeURIComponent(q.slice(0, 300)) : ''));
  }
  return back(next);
}

/** The flag on the login wins; accounts from before onboarding existed count as done via the profile date (migration 0005). */
async function onboarded(id: string, flag: unknown) {
  if (flag === true) return true;
  if (flag === false) return false;
  const { data, error } = await admin().from('profiles').select('onboarded_at').eq('id', id).maybeSingle();
  if (error) return false;
  return !!data?.onboarded_at;
}
