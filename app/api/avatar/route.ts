import { mode } from '@/lib/server/env';
import { currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/**
 * Serves a Google profile photo from our own domain. Only *.googleusercontent.com over https,
 * only images, at most 1 MB, and only for signed-in people, so it can't be used to fetch anything else.
 */
export async function GET(req: Request) {
  if (mode !== 'full' || !(await currentUser())) return new Response(null, { status: 401 });
  const raw = new URL(req.url).searchParams.get('u') || '';
  let u: URL;
  try { u = new URL(raw); } catch { return new Response(null, { status: 400 }); }
  if (u.protocol !== 'https:' || !u.hostname.endsWith('.googleusercontent.com')) return new Response(null, { status: 400 });
  try {
    const r = await fetch(u, { redirect: 'error', signal: AbortSignal.timeout(6000), headers: { accept: 'image/*' } });
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/')) return new Response(null, { status: 404 });
    const buf = await r.arrayBuffer();
    if (buf.byteLength > 1_000_000) return new Response(null, { status: 413 });
    return new Response(buf, { headers: { 'content-type': type, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
  } catch {
    return new Response(null, { status: 404 });
  }
}
