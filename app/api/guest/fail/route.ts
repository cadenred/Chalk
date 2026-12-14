import { z } from 'zod';
import { mode } from '@/lib/server/env';
import { json } from '@/lib/server/http';
import { rateLimit } from '@/lib/server/ratelimit';
import { parseBody } from '@/lib/server/schemas';
import { admin } from '@/lib/server/supabase';
import { browserOf } from '@/lib/server/browser';

export const dynamic = 'force-dynamic';

const Body = z.object({
  reason: z.enum(['load', 'timeout', 'error', 'unsupported', 'rejected', 'other']),
  code: z.string().max(20).optional(),
  retried: z.boolean().optional(),
});

/** A guest start that failed the quick safety check: reason, browser family and platform only. */
export async function POST(req: Request) {
  if (mode !== 'full') return json({ ok: true });
  const limited = await rateLimit(req, 'guestfail', [{ per: 'ip', n: 30, windowS: 600 }]);
  if (limited) return limited;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  const { browser, platform } = browserOf(req.headers.get('user-agent') || '');
  const { error } = await admin().from('guest_start_fails').insert({ reason: b.reason, code: b.code ?? null, browser, platform, retried: !!b.retried });
  if (error) console.warn('[chalk] guest_start_fails', error.message);
  return json({ ok: true });
}
