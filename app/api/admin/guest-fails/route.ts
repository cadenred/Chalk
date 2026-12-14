import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: guest starts that failed the quick safety check, last 14 days, by reason and by browser. */
export async function GET() {
  const u = await requireOwner();
  if (u instanceof Response) return u;
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  const { data, error } = await admin().from('guest_start_fails').select('reason,code,browser,platform,at').gte('at', since).order('at', { ascending: false }).limit(5000);
  if (error) return fail(500, 'Run migration 0019_guest_start_fails.sql in Supabase first. (' + error.message + ')');
  const rows = data || [];
  const tally = (f: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(f(r), (m.get(f(r)) || 0) + 1);
    return [...m].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
  };
  return json({ total: rows.length, reasons: tally((r) => r.reason + (r.code ? ` (${r.code})` : '')), browsers: tally((r) => `${r.browser} on ${r.platform}`), last: rows[0]?.at ?? null });
}
