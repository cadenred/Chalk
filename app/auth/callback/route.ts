import { NextResponse } from 'next/server';
import { mode } from '@/lib/server/env';
import { userClient } from '@/lib/server/supabase';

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
  if (err) return back(`/login?err=${encodeURIComponent(err.slice(0, 160))}&next=${encodeURIComponent(next)}`);
  if (!code) return back(`/login?next=${encodeURIComponent(next)}`);
  const sb = await userClient();
  const { error } = await sb.auth.exchangeCodeForSession(code);
  if (error) {
    console.error('[chalk] google callback', error.message);
    return back(`/login?err=${encodeURIComponent('Google sign-in did not finish. Try again.')}&next=${encodeURIComponent(next)}`);
  }
  return back(next);
}
