import { NextResponse } from 'next/server';
import { env } from '@/lib/server/env';
import { currentUser } from '@/lib/server/supabase';
import { rateLimit, LIMITS } from '@/lib/server/ratelimit';
import { store } from '@/lib/server/store';
import { staticLesson } from '@/lib/demo';

export const dynamic = 'force-dynamic';

// Where they were, in words a person would say ("I need help with ...")
const SCREENS: Record<string, string> = {
  '/': 'the Home screen', '/library': 'the Library', '/lessons': 'My lessons', '/credits': 'the Plans screen', '/account': 'the Account screen',
  '/login': 'signing in', '/welcome': 'the welcome screen', '/costs': 'the costs page', '/privacy': 'the Privacy page', '/terms': 'the Terms page', '/refunds': 'the Refunds page',
};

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
  const u = await currentUser().catch(() => null);
  let place = SCREENS[path] || (path.startsWith('/admin') ? 'the Admin area' : 'the app');
  if (path.startsWith('/l/')) {
    const id = path.slice(3).split('/')[0];
    let title = '';
    try {
      const st = staticLesson(id);
      if (st) title = st.outline.title;
      else {
        const row = await store.getLesson(id);
        // only a lesson they could open themselves: a public one, or their own
        if (row && (!row.hidden || (u && row.created_by === u.id))) title = row.title || '';
      }
    } catch { /* fall back */ }
    title = title.replace(/\s+/g, ' ').trim().slice(0, 60);
    place = title ? `my lesson on ${title}` : 'a lesson';
  }
  const first = (u?.meta?.name || '').trim().split(/\s+/)[0]?.slice(0, 30);
  const text = first ? `Hi, I'm ${first}. I need help with ${place}.` : `Hi, I need help with ${place}.`;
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
