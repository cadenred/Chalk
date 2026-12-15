/** Pass names shown to people: Curious (day), Keen (week), Sharp (month), Wise (3 months).
 *  Passes bought or gifted before the rename are stored as "Month Pass" etc.; this maps them to the new names. */
export function friendlyPass(name: string | null | undefined): string {
  const n = (name || '').trim();
  if (!n) return 'Pass';
  if (/^(curious|keen|sharp|wise)$/i.test(n)) return n.charAt(0).toUpperCase() + n.slice(1).toLowerCase();
  if (/^day pass$/i.test(n)) return 'Curious';
  if (/^week pass$/i.test(n)) return 'Keen';
  if (/^month pass$/i.test(n)) return 'Sharp';
  if (/^(3-month|semester|3 month)/i.test(n)) return 'Wise';
  const m = n.match(/^(\d+)-day pass$/i);
  if (m) { const d = Number(m[1]); return d <= 1 ? 'Curious' : d <= 7 ? 'Keen' : d <= 31 ? 'Sharp' : 'Wise'; }
  return n;
}

/** The pass type for a length in days. The name and label come from the length, never from env text. */
export function passKind(days: number): { name: string; label: string } {
  if (days <= 1) return { name: 'Curious', label: 'Day Pass' };
  if (days <= 7) return { name: 'Keen', label: 'Week Pass' };
  if (days <= 31) return { name: 'Sharp', label: 'Month Pass' };
  return { name: 'Wise', label: '3-Month Pass' };
}
/** "Month Pass" for a pass called Sharp (or "Month Pass"), used as the sub-label. */
export function passLabel(name: string | null | undefined): string {
  const n = friendlyPass(name);
  return n === 'Curious' ? 'Day Pass' : n === 'Keen' ? 'Week Pass' : n === 'Sharp' ? 'Month Pass' : n === 'Wise' ? '3-Month Pass' : '';
}
