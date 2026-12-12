import { env } from '@/lib/server/env';
import { admin } from '@/lib/server/supabase';

/** Today in UTC (= Ghana time), as YYYY-MM-DD: the day free lessons are counted on. */
export const freeDay = () => new Date().toISOString().slice(0, 10);

/**
 * Free new lessons left today for each account (accounts on one phone share an allowance).
 * Accounts not linked to an allowance yet get the full daily number; if migration 0009 hasn't been run, null.
 */
export async function freeLeft(userIds: string[]): Promise<Map<string, number> | null> {
  const out = new Map<string, number>();
  if (!userIds.length) return out;
  const db = admin();
  const p = await db.from('profiles').select('id,free_key').in('id', userIds);
  if (p.error) { console.error('[chalk] free_key read (run migration 0009):', p.error.message); return null; }
  const rows = (p.data || []) as { id: string; free_key: string | null }[];
  const keys = [...new Set(rows.map((r) => r.free_key).filter((k): k is string => !!k))];
  const used = new Map<string, number>();
  if (keys.length) {
    const d = await db.from('free_daily').select('key,used').eq('day', freeDay()).in('key', keys);
    if (d.error) { console.error('[chalk] free_daily read:', d.error.message); return null; }
    for (const r of (d.data || []) as { key: string; used: number }[]) used.set(r.key, r.used);
  }
  for (const r of rows) out.set(r.id, Math.max(0, env.freePerDay - (r.free_key ? used.get(r.free_key) || 0 : 0)));
  return out;
}
