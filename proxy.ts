/* Runs before every page and API request (Next.js 16 "proxy", formerly middleware):
 *  1. Blocks cross-site writes to the API (CSRF): a POST/DELETE must come from Creide's own pages.
 *  2. Keeps the Supabase auth cookie fresh. */
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

/** True if a state-changing request came from this site (not another site's form or script). */
function sameOrigin(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin' || site === 'none';
  const origin = req.headers.get('origin');
  if (!origin) return true; // old browsers / server-to-server: cookies alone (SameSite=Lax) still protect these
  try {
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host');
    return new URL(origin).host === host;
  } catch { return false; }
}

export async function proxy(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith('/api/') && !SAFE.has(req.method) && !sameOrigin(req)) {
    return NextResponse.json({ error: 'Blocked: that request did not come from Creide.', code: 'origin' }, { status: 403 });
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !process.env.SUPABASE_SECRET_KEY) return NextResponse.next();
  let res = NextResponse.next({ request: req });
  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => req.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => req.cookies.set(name, value));
        res = NextResponse.next({ request: req });
        // auth cookies: SameSite=Lax always, Secure on https
        const secure = req.nextUrl.protocol === 'https:';
        list.forEach(({ name, value, options }) => res.cookies.set(name, value, { ...options, sameSite: 'lax', secure: secure || options?.secure }));
      },
    },
  });
  await sb.auth.getUser();
  return res;
}

export const config = {
  // The Paystack webhook is excluded: Paystack's servers call it, and it checks its own signature.
  matcher: ['/((?!_next/static|_next/image|icons|demo|fonts|sw.js|swe-worker|manifest.webmanifest|favicon.ico|api/pay/webhook|api/audio).*)'],
};
