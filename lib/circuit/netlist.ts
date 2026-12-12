/*
 * SPICE-flavoured netlist parser.
 *
 *   V1 in 0 12        voltage source, + on the first node
 *   I1 a b 2m         current source, current flows a -> b through the source
 *   R1 in mid 4k
 *   C1 mid 0 10u      open in DC analysis
 *   L1 a b 1m         short in DC analysis
 *   D1 a k            diode (drawn, not simulated)
 *   S1 a b            switch (drawn closed, simulated as a wire)
 *   PA out            terminal named "A" on node out
 *
 * Node "0" or "gnd" is ground. Lines starting with * or ; are comments.
 */

export type Kind = 'R' | 'V' | 'I' | 'C' | 'L' | 'D' | 'S' | 'P';

export interface Comp {
  name: string;
  kind: Kind;
  nodes: string[];
  value: number | null;
  raw: string;
}

const SI: Record<string, number> = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, m: 1e-3, u: 1e-6, µ: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15 };

export function parseValue(s: string | undefined): number | null {
  if (!s) return null;
  const m = /^([-+]?\d*\.?\d+(?:e[-+]?\d+)?)\s*(meg|[tgkmuµnpf])?/i.exec(s.trim());
  if (!m) return null;
  const mult = m[2] ? SI[m[2].toLowerCase()] ?? 1 : 1;
  return +(parseFloat(m[1]) * mult).toPrecision(12);
}

export const isGround = (n: string) => n === '0' || n.toLowerCase() === 'gnd';
export const normNode = (n: string) => (isGround(n) ? '0' : n);

export function parseNetlist(src: string): Comp[] {
  const out: Comp[] = [];
  for (const line of src.split(/\r?\n|;(?=\s*[A-Za-z])/)) {
    const t = line.trim();
    if (!t || t.startsWith('*') || t.startsWith(';') || t.startsWith('.')) continue;
    const parts = t.split(/\s+/);
    const name = parts[0];
    const kind = name[0].toUpperCase() as Kind;
    if (!'RVICLDSP'.includes(kind)) continue;
    if (kind === 'P') {
      if (parts.length < 2) continue;
      out.push({ name, kind, nodes: [normNode(parts[1])], value: null, raw: '' });
      continue;
    }
    if (parts.length < 3) continue;
    let valTok = parts[3];
    if (valTok && /^dc$/i.test(valTok)) valTok = parts[4];
    out.push({ name, kind, nodes: [normNode(parts[1]), normNode(parts[2])], value: parseValue(valTok), raw: valTok ?? '' });
  }
  return out;
}

const UNIT: Partial<Record<Kind, string>> = { R: 'Ω', V: 'V', I: 'A', C: 'F', L: 'H' };

/** "4.7 kΩ", "12 V", "10 µF". */
export function fmtValue(kind: Kind, v: number | null): string {
  if (v == null) return '';
  const unit = UNIT[kind] ?? '';
  const a = Math.abs(v);
  const pre: [number, string][] = [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
  for (const [m, p] of pre) {
    if (a >= m || m === 1e-12) {
      const n = v / m;
      const s = Number.isInteger(n) ? String(n) : String(+n.toPrecision(3));
      return `${s} ${p}${unit}`.replace(' Ω', 'Ω');
    }
  }
  return `${v} ${unit}`;
}
