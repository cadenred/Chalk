import type { ClientConfig } from './types';

export type PlanT = ClientConfig['plans'][number];

/** Cedis, rounded to the nearest 10 pesewas: 1.5 → "1.50", 2.0 → "2", 3.57 → "3.60". */
export function cedis(x: number) {
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

/** "Up to 10 new lessons a day": what every pass gives (CHALK_FAIR_USE_DAY). */
export const perDayCap = (cap = 10) => `up to ${cap} new lesson${cap === 1 ? '' : 's'} a day`;

export function planLength(p: PlanT, cap = 10) {
  if (p.kind === 'pack') return `${p.lessons} new lesson${p.lessons === 1 ? '' : 's'}`;
  const d = p.days ?? 0;
  if (d === 1) return `24 hours · up to ${cap} new lesson${cap === 1 ? '' : 's'}`;
  if (d >= 60 && d % 30 === 0) return `${d / 30} months · ${perDayCap(cap)}`;
  return `${d} days · ${perDayCap(cap)}`;
}

export function planRate(p: PlanT) {
  if (p.kind === 'pack') return `about GH₵ ${cedis(p.ghs / (p.lessons || 1))} a lesson`;
  if (p.days === 1) return 'starts the moment you pay';
  return `about GH₵ ${cedis(p.ghs / (p.days || 1))} a day`;
}

/** "5 hours left" under a day, else "3 days left". */
export function passLeft(until: string) {
  const ms = new Date(until).getTime() - Date.now();
  if (ms < 86_400_000) {
    const h = Math.max(1, Math.ceil(ms / 3_600_000));
    return `${h} hour${h === 1 ? '' : 's'} left`;
  }
  const d = daysLeft(until);
  return `${d} day${d === 1 ? '' : 's'} left`;
}

export function daysLeft(until: string) {
  return Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 86_400_000));
}
