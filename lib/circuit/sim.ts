/* DC operating point by modified nodal analysis. Used to check every number a
 * circuit lesson states, before it is said. R, V, I are simulated; C is open,
 * L and closed switches are wires; diodes are left out (flagged). */
import { type Comp, parseNetlist } from './netlist';

export interface CompResult {
  name: string;
  /** V(node1) - V(node2) */
  voltage: number;
  /** Current from node1 to node2 through the component (for sources: through the source, node1 -> node2). */
  current: number;
  power: number;
}
export interface SimResult {
  ok: boolean;
  error?: string;
  nodes: Record<string, number>;
  comps: CompResult[];
  warnings: string[];
  thevenin?: { a: string; b: string; vth: number; rth: number; isc: number | null };
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-12) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

interface OpOpts {
  zeroSources?: boolean;
  /** Extra 1 A current injected into node `into` from node `from`. */
  test?: { into: string; from: string; amps: number };
}

function operatingPoint(comps: Comp[], o: OpOpts = {}) {
  const warnings: string[] = [];
  const nodeSet = new Set<string>();
  for (const c of comps) if (c.kind !== 'P') c.nodes.forEach((n) => n !== '0' && nodeSet.add(n));
  if (o.test) [o.test.into, o.test.from].forEach((n) => n !== '0' && nodeSet.add(n));
  const nodes = [...nodeSet];
  const idx = (n: string) => (n === '0' ? -1 : nodes.indexOf(n));
  // voltage-defined branches: V sources, inductors, switches
  const vb = comps.filter((c) => c.kind === 'V' || c.kind === 'L' || c.kind === 'S');
  const N = nodes.length + vb.length;
  if (N === 0) return { ok: false as const, error: 'Empty circuit', warnings };
  const A = Array.from({ length: N }, () => new Array(N).fill(0));
  const b = new Array(N).fill(0);
  const stamp = (i: number, j: number, v: number) => { if (i >= 0 && j >= 0) A[i][j] += v; };
  for (const c of comps) {
    const [p, q] = c.nodes.map(idx);
    if (c.kind === 'R') {
      if (!c.value || c.value <= 0) { warnings.push(`${c.name} has no valid resistance`); continue; }
      const g = 1 / c.value;
      stamp(p, p, g); stamp(q, q, g); stamp(p, q, -g); stamp(q, p, -g);
    } else if (c.kind === 'I') {
      const v = o.zeroSources ? 0 : c.value ?? 0;
      // current leaves node1 through the source and enters node2 (SPICE convention)
      if (p >= 0) b[p] -= v;
      if (q >= 0) b[q] += v;
    } else if (c.kind === 'D') warnings.push(`${c.name} (diode) is not simulated`);
  }
  // keep floating nodes solvable: tiny leak to ground
  for (let i = 0; i < nodes.length; i++) A[i][i] += 1e-12;
  vb.forEach((c, k) => {
    const row = nodes.length + k;
    const [p, q] = c.nodes.map(idx);
    if (p >= 0) { A[p][row] += 1; A[row][p] += 1; }
    if (q >= 0) { A[q][row] -= 1; A[row][q] -= 1; }
    b[row] = c.kind === 'V' && !o.zeroSources ? c.value ?? 0 : 0;
  });
  if (o.test) {
    const i = idx(o.test.into), j = idx(o.test.from);
    if (i >= 0) b[i] += o.test.amps;
    if (j >= 0) b[j] -= o.test.amps;
  }
  const x = solve(A, b);
  if (!x) return { ok: false as const, error: 'Circuit cannot be solved (floating part or source loop?)', warnings };
  const V: Record<string, number> = { '0': 0 };
  nodes.forEach((n, i) => (V[n] = x[i]));
  const comps2: CompResult[] = [];
  for (const c of comps) {
    if (c.kind === 'P') continue;
    const vd = (V[c.nodes[0]] ?? 0) - (V[c.nodes[1]] ?? 0);
    let cur = 0;
    if (c.kind === 'R' && c.value) cur = vd / c.value;
    else if (c.kind === 'I') cur = o.zeroSources ? 0 : c.value ?? 0;
    else if (c.kind === 'V' || c.kind === 'L' || c.kind === 'S') cur = x[nodes.length + vb.indexOf(c)];
    comps2.push({ name: c.name, voltage: vd, current: cur, power: vd * cur });
  }
  return { ok: true as const, V, comps: comps2, warnings };
}

const round = (n: number) => (Math.abs(n) < 1e-12 ? 0 : +n.toPrecision(6));

export function simulate(netlist: string, opts: { thevenin?: { a: string; b: string }; remove?: string[] } = {}): SimResult {
  let comps = parseNetlist(netlist);
  if (opts.remove?.length) comps = comps.filter((c) => !opts.remove!.includes(c.name));
  const op = operatingPoint(comps);
  if (!op.ok) return { ok: false, error: op.error, nodes: {}, comps: [], warnings: op.warnings };
  const res: SimResult = {
    ok: true,
    nodes: Object.fromEntries(Object.entries(op.V).map(([k, v]) => [k, round(v)])),
    comps: op.comps.map((c) => ({ name: c.name, voltage: round(c.voltage), current: round(c.current), power: round(c.power) })),
    warnings: op.warnings,
  };
  if (opts.thevenin) {
    const { a, b } = opts.thevenin;
    const vth = (op.V[a] ?? 0) - (op.V[b] ?? 0);
    const t = operatingPoint(comps, { zeroSources: true, test: { into: a, from: b, amps: 1 } });
    if (t.ok) {
      const rth = (t.V[a] ?? 0) - (t.V[b] ?? 0);
      res.thevenin = { a, b, vth: round(vth), rth: round(rth), isc: Math.abs(rth) > 1e-9 ? round(vth / rth) : null };
    } else res.warnings.push('Could not compute Thevenin resistance: ' + t.error);
  }
  return res;
}
