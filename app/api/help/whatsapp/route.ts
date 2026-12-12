import { NextResponse } from 'next/server';
import { env } from '@/lib/server/env';
import { currentUser } from '@/lib/server/supabase';
import { rateLimit, LIMITS } from '@/lib/server/ratelimit';

export const dynamic = 'force-dynamic';

const SCREENS: Record<string, string> = { '/': 'Home', '/library': 'Library', '/credits': 'Credits', '/account': 'Account', '/login': 'Sign in', '/costs': 'Costs' };

/**
 * Sends people to WhatsApp with a pre-filled message. The number lives only in the
 * WHATSAPP_NUMBER env var and this redirect, so it never appears in the app's pages.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!env.whatsappNumber) return NextResponse.redirect(new URL('/', url.origin));
  const limited = await rateLimit(req, 'help', LIMITS.help);
  if (limited) return limited;
  const path = (url.searchParams.get('screen') || '/').replace(/[^\w\-/]/g, '').slice(0, 80);
  const screen = path.startsWith('/l/') ? `Lesson ${path.slice(3, 11)}` : SCREENS[path] || path;
  const u = await currentUser().catch(() => null);
  const acct = u ? `account ${u.id.slice(0, 8)}` : 'not signed in';
  const text = `Hi Chalk, I need help.\n\n(Screen: ${screen} · ${acct})`;
  const n = env.whatsappNumber, t = encodeURIComponent(text);
  const web = `https://wa.me/${n}?text=${t}`;
  // Phones: open the WhatsApp app itself. Going through wa.me from a redirect lands on WhatsApp's web page instead.
  const ua = req.headers.get('user-agent') || '';
  const target = /Android/i.test(ua)
    ? `intent://send?phone=${n}&text=${t}#Intent;scheme=whatsapp;package=com.whatsapp;S.browser_fallback_url=${encodeURIComponent(web)};end`
    : /iPhone|iPad|iPod/i.test(ua) ? `whatsapp://send?phone=${n}&text=${t}` : web;
  // set Location by hand so app links stay exactly as written (no added slash)
  return new Response(null, { status: 302, headers: { location: target, 'cache-control': 'no-store' } });
}
