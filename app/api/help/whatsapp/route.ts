import { NextResponse } from 'next/server';
import { env } from '@/lib/server/env';
import { currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

const SCREENS: Record<string, string> = { '/': 'Home', '/library': 'Library', '/credits': 'Credits', '/account': 'Account', '/login': 'Sign in', '/costs': 'Costs' };

/**
 * Sends people to WhatsApp with a pre-filled message. The number lives only in the
 * WHATSAPP_NUMBER env var and this redirect, so it never appears in the app's pages.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  if (!env.whatsappNumber) return NextResponse.redirect(new URL('/', url.origin));
  const path = (url.searchParams.get('screen') || '/').slice(0, 80);
  const screen = path.startsWith('/l/') ? `Lesson ${path.slice(3, 11)}` : SCREENS[path] || path;
  const u = await currentUser().catch(() => null);
  const acct = u ? `account ${u.id.slice(0, 8)}` : 'not signed in';
  const text = `Hi Chalk, I need help.\n\n(Screen: ${screen} · ${acct})`;
  const res = NextResponse.redirect(`https://wa.me/${env.whatsappNumber}?text=${encodeURIComponent(text)}`, 302);
  res.headers.set('cache-control', 'no-store');
  return res;
}
