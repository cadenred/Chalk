import 'server-only';
import { mode } from './env';
import { fail } from './http';
import { admin, clientIds } from './supabase';

/** One rule: at most `n` requests per `windowS` seconds, counted per signed-in user or per network (IP). */
export interface Rule { per: 'user' | 'ip'; n: number; windowS: number }

export const SLOW_DOWN = 'Slow down a little. Try again in a minute.';

// Local mode (no database): count in memory. Fine for one dev server.
const mem = new Map<string, { w: number; n: number }>();
function memHit(key: string, windowS: number, limit: number) {
  const w = Math.floor(Date.now() / 1000 / windowS);
  const cur = mem.get(key);
  const n = cur && cur.w === w ? cur.n + 1 : 1;
  mem.set(key, { w, n });
  if (mem.size > 5000) for (const [k, v] of mem) if (v.w !== w) mem.delete(k);
  return n <= limit;
}

/**
 * Check the rules for one action. Returns a 429 Response if any rule is over its limit, else null.
 * Counts live in Postgres (rate_hit), so they hold across Vercel's many server instances.
 * If the limiter itself breaks (e.g. migration 0004 not run yet) the request is let through and logged.
 */
export async function rateLimit(req: Request, action: string, rules: Rule[], userId?: string | null): Promise<Response | null> {
  const { ip } = clientIds(req);
  for (const r of rules) {
    const who = r.per === 'user' ? (userId ? `u:${userId}` : ip ? `ip:${ip}` : '') : ip ? `ip:${ip}` : '';
    if (!who) continue;
    const key = `${action}:${r.per}:${r.windowS}:${who}`;
    let ok = true;
    if (mode !== 'full') ok = memHit(key, r.windowS, r.n);
    else {
      const { data, error } = await admin().rpc('rate_hit', { p_key: key, p_window_s: r.windowS, p_limit: r.n });
      if (error) { console.error('[chalk] rate limit unavailable (run migration 0004)', error.message); return null; }
      ok = data !== false;
    }
    if (!ok) {
      const res = fail(429, SLOW_DOWN, 'rate');
      res.headers.set('retry-after', String(Math.min(r.windowS, 600)));
      return res;
    }
  }
  return null;
}

/** Limits per action. Generous for real people, tight enough to stop scripts and runaway bills. */
// Per-IP numbers are bot-level ceilings only: Ghana's mobile carriers (CGNAT) and campus Wi-Fi put many strangers on one IP.
export const LIMITS = {
  lesson: [{ per: 'user', n: 6, windowS: 600 }, { per: 'ip', n: 300, windowS: 3600 }],
  ask: [{ per: 'user', n: 20, windowS: 600 }, { per: 'ip', n: 400, windowS: 600 }],
  aside: [{ per: 'user', n: 40, windowS: 600 }, { per: 'ip', n: 500, windowS: 600 }],
  intent: [{ per: 'user', n: 30, windowS: 600 }, { per: 'ip', n: 400, windowS: 600 }],
  search: [{ per: 'ip', n: 300, windowS: 60 }],
  snap: [{ per: 'user', n: 15, windowS: 600 }, { per: 'ip', n: 200, windowS: 600 }],
  stt: [{ per: 'user', n: 40, windowS: 600 }, { per: 'ip', n: 500, windowS: 600 }],
  tts: [{ per: 'user', n: 200, windowS: 600 }, { per: 'ip', n: 2000, windowS: 600 }],
  register: [{ per: 'ip', n: 5, windowS: 3600 }],
  pay: [{ per: 'user', n: 5, windowS: 600 }, { per: 'ip', n: 15, windowS: 600 }],
  payOtp: [{ per: 'user', n: 10, windowS: 600 }],
  payStatus: [{ per: 'user', n: 60, windowS: 60 }],
  help: [{ per: 'ip', n: 100, windowS: 600 }],
  progress: [{ per: 'user', n: 60, windowS: 60 }],
  events: [{ per: 'user', n: 80, windowS: 600 }, { per: 'ip', n: 800, windowS: 600 }],
  feedback: [{ per: 'user', n: 10, windowS: 600 }, { per: 'ip', n: 200, windowS: 3600 }],
  deleteAccount: [{ per: 'user', n: 5, windowS: 3600 }],
  onboard: [{ per: 'user', n: 20, windowS: 600 }],
  admin: [{ per: 'user', n: 120, windowS: 60 }],
} satisfies Record<string, Rule[]>;
