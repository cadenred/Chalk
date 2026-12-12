/** When today's free lessons refill: midnight UTC (= Ghana time). "in 5 hours", "in 40 minutes". */
export function refillIn(now = new Date()): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const min = Math.max(1, Math.round((next - now.getTime()) / 60000));
  if (min < 60) return `in ${min} minute${min === 1 ? '' : 's'}`;
  const h = Math.round(min / 60);
  return `in ${h} hour${h === 1 ? '' : 's'}`;
}

/** "2 free lessons every day" / "1 free lesson every day". */
export const perDay = (n: number) => `${n} free lesson${n === 1 ? '' : 's'} every day`;
