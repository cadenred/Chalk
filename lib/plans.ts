import type { ClientConfig } from './types';

export type PlanT = ClientConfig['plans'][number];

/** Cedis, rounded to the nearest 10 pesewas: 1.5 → "1.50", 2.0 → "2", 3.57 → "3.60". */
export function cedis(x: number) {
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
}

export function planLength(p: PlanT) {
  if (p.kind === 'pack') return `${p.lessons} new lessons`;
  const d = p.days ?? 0;
  if (d >= 60 && d % 30 === 0) return `${d / 30} months, unlimited`;
  return `${d} days, unlimited`;
}

export function planRate(p: PlanT) {
  if (p.kind === 'pack') return `about GH₵ ${cedis(p.ghs / (p.lessons || 1))} a lesson`;
  return `about GH₵ ${cedis(p.ghs / (p.days || 1))} a day`;
}

export function daysLeft(until: string) {
  return Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 86_400_000));
}
