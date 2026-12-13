import 'server-only';
/* Daily budget for guest lessons on the backup AI (CHALK_GUEST_BACKUP_USD_DAY, USD estimated from tokens). */
import { env, mode } from './env';
import { admin } from './supabase';

const today = () => new Date().toISOString().slice(0, 10);

/** Fire-and-forget: never slows a lesson. */
export function addGuestSpend(usd: number) {
  if (mode !== 'full' || !(usd > 0)) return;
  admin().rpc('add_guest_spend', { p_usd: usd }).then(({ error }) => { if (error) console.warn('[chalk] guest spend', error.message); }, () => {});
}

/** True while today's guest backup spend is under the budget. Unknown (migration missing) counts as under. */
export async function guestBudgetLeft() {
  if (mode !== 'full') return true;
  if (env.guestBackupUsdDay <= 0) return false;
  const { data, error } = await admin().from('guest_spend').select('usd').eq('day', today()).maybeSingle();
  if (error) return true;
  return Number(data?.usd ?? 0) < env.guestBackupUsdDay;
}
