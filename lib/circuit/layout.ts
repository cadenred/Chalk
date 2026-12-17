/* Netlist -> laid-out, hand-drawn schematic elements. Runs on the server.
 * The model writes netlists, never coordinates; elkjs places components and
 * routes wires orthogonally; we draw standard symbols on top. */
import ELK from 'elkjs/lib/elk.bundled.js';
import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api';
import type { BoardEl, Pt } from '../types';
import { Hand, circ, r1 } from '../board/hand';
import { type Comp, fmtValue, parseNetlist } from './netlist';

const LEN = 60; // symbol length along its axis
const THK = 24; // symbol thickness

type Side = 'NORTH' | 'SOUTH' | 'WEST' | 'EAST';
interface Placed {
  comp: Comp;
  vertical: boolean;
  /** true when node1 is at the bottom/right end (flipped). */
  flip: boolean;
  w: number;
  h: number;
}

function orient(c: Comp): Placed {
  if (c.kind === 'P') return { comp: c, vertical: false, flip: false, w: 12, h: 12 };
  let vertical = false, flip = false;
  if (c.kind === 'V' || c.kind === 'I') {
    vertical = true;
    flip = c.nodes[0] === '0' && c.nodes[1] !== '0';
  } else if (c.nodes[1] === '0') vertical = true;
  else if (c.nodes[0] === '0') { vertical = true; flip = true; }
  return { comp: c, vertical, flip, w: vertical ? THK : LEN, h: vertical ? LEN : THK };
}

function portSide(p: Placed, k: number): Side {
  if (p.comp.kind === 'P') return 'WEST';
  const first = (k === 0) !== p.flip;
  return p.vertical ? (first ? 'NORTH' : 'SOUTH') : first ? 'WEST' : 'EAST';
}
function portPos(p: Placed, side: Side): Pt {
  switch (side) {
    case 'NORTH': return [p.w / 2, 0];
    case 'SOUTH': return [p.w / 2, p.h];
    case 'WEST': return [0, p.h / 2];
    case 'EAST': return [p.w, p.h / 2];
  }
}

/* Symbol shapes in a canonical frame: u runs 0..LEN from terminal 1 to terminal 2, v is perpendicular. */
type Shape = { poly?: Pt[]; circle?: { u: number; v: number; r: number }; fill?: Pt[] };
function symbol(kind: Comp['kind']): Shape[] {
  const lead = (a: number, b: number): Shape => ({ poly: [[a, 0], [b, 0]] });
  switch (kind) {
    case 'R': {
      const pts: Pt[] = [[14, 0]];
      for (let i = 0; i < 6; i++) pts.push([14 + 32 / 6 * (i + 0.5), i % 2 ? 7 : -7]);
      pts.push([46, 0]);
      return [lead(0, 14), { poly: pts }, lead(46, LEN)];
    }
    case 'C':
      return [lead(0, 26), { poly: [[26, -11], [26, 11]] }, { poly: [[34, -11], [34, 11]] }, lead(34, LEN)];
    case 'L': {
      const pts: Pt[] = [];
      for (let k = 0; k < 4; k++) for (let a = 0; a <= 8; a++) {
        const t = (a / 8) * Math.PI;
        pts.push([12 + k * 9 + 4.5 - 4.5 * Math.cos(t), -6 * Math.sin(t)]);
      }
      return [lead(0, 12), { poly: pts }, lead(48, LEN)];
    }
    case 'V':
      return [lead(0, 16), { circle: { u: 30, v: 0, r: 14 } }, { poly: [[20, -4], [20, 4]] }, { poly: [[16, 0], [24, 0]] }, { poly: [[40, -4], [40, 4]] }, lead(44, LEN)];
    case 'I':
      return [lead(0, 16), { circle: { u: 30, v: 0, r: 14 } }, { poly: [[21, 0], [39, 0]] }, { poly: [[34, -5], [39, 0], [34, 5]] }, lead(44, LEN)];
    case 'D':
      return [lead(0, 22), { poly: [[22, -9], [22, 9], [38, 0], [22, -9]] }, { poly: [[38, -9], [38, 9]] }, lead(38, LEN)];
    case 'S':
      return [lead(0, 20), { circle: { u: 22, v: 0, r: 2 } }, { poly: [[22, 0], [39, -8]] }, { circle: { u: 40, v: 0, r: 2 } }, lead(42, LEN)];
    default:
      return [lead(0, LEN)];
  }
}

export interface CircuitBox { x: number; y: number; w: number; h: number }

export interface CircuitLayout {
  elements: BoardEl[];
  refs: Record<string, string>;
}

const elk = new ELK();

export async function layoutCircuit(cid: string, netlist: string, box: CircuitBox, labels?: Record<string, string>): Promise<CircuitLayout> {
  const comps = parseNetlist(netlist);
  if (!comps.length) throw new Error('Empty netlist');
  const placed = comps.map(orient);
  const children = placed.map((p) => ({
    id: p.comp.name,
    width: p.w,
    height: p.h,
    layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
    ports: p.comp.nodes.map((_, k) => {
      const side = portSide(p, k);
      const [x, y] = portPos(p, side);
      return { id: `${p.comp.name}:${k}`, x, y, width: 0, height: 0, layoutOptions: { 'elk.port.side': side } };
    }),
  }));
  // nets -> edges from the first port on the net to each other port
  const nets = new Map<string, string[]>();
  comps.forEach((c) => c.nodes.forEach((n, k) => nets.set(n, [...(nets.get(n) || []), `${c.name}:${k}`])));
  const edges: { id: string; sources: string[]; targets: string[]; net: string }[] = [];
  let e = 0;
  for (const [net, ports] of nets) for (let i = 1; i < ports.length; i++) edges.push({ id: `e${e++}`, sources: [ports[0]], targets: [ports[i]], net });

  const graph: ElkNode = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': 'RIGHT',
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.spacing.nodeNode': '34',
      'elk.layered.spacing.nodeNodeBetweenLayers': '46',
      'elk.spacing.edgeNode': '16',
      'elk.spacing.edgeEdge': '12',
      'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
      'elk.layered.crossingMinimization.semiInteractive': 'true',
      'elk.padding': '[top=26,left=10,bottom=10,right=70]',
    },
    children,
    edges: edges.map(({ id, sources, targets }) => ({ id, sources, targets })),
  };
  const g = await elk.layout(graph);

  const W = g.width || 1, H = g.height || 1;
  const s = Math.min(box.w / W, box.h / H, 1.35);
  const ox = box.x + (box.w - W * s) / 2, oy = box.y + (box.h - H * s) / 2;
  const T = (p: Pt): Pt => [r1(ox + p[0] * s), r1(oy + p[1] * s)];

  const out: BoardEl[] = [];
  const refs: Record<string, string> = {};
  const pos = new Map((g.children || []).map((n) => [n.id, n]));

  for (const p of placed) {
    const n = pos.get(p.comp.name)!;
    const id = `${cid}.${p.comp.name}`;
    const hand = new Hand(id);
    const nx = n.x ?? 0, ny = n.y ?? 0;
    const val = fmtValue(p.comp.kind, p.comp.value);
    const label = labels?.[p.comp.name] ?? (p.comp.kind === 'P' ? p.comp.name.slice(1) : `${p.comp.name}${val ? '  ' + val : ''}`);
    refs[id] = p.comp.kind === 'P' ? `terminal ${label}` : `${p.comp.name}${val ? ` (${val})` : ''}`;
    if (p.comp.kind === 'P') {
      const c = T([nx + 6, ny + 6]);
      const lead = hand.L([T([nx, ny + 6]), [c[0] - 4, c[1]]]);
      out.push({ type: 'path', id, ref: id, d: `${lead} ${circ(c[0], c[1], 4)}` });
      out.push({ type: 'text', id: `${id}.lbl`, ref: id, x: c[0] + 7, y: c[1] + 6, text: label, size: 20 });
      continue;
    }
    // map canonical (u, v) to world
    const map = (u: number, v: number): Pt => {
      const uu = p.flip ? LEN - u : u;
      const vv = p.flip ? -v : v;
      return p.vertical ? T([nx + THK / 2 + vv, ny + uu]) : T([nx + uu, ny + THK / 2 + vv]);
    };
    const parts: string[] = [];
    for (const sh of symbol(p.comp.kind)) {
      if (sh.poly) parts.push(hand.L(sh.poly.map(([u, v]) => map(u, v)), 0.5));
      if (sh.circle) { const c = map(sh.circle.u, sh.circle.v); parts.push(circ(c[0], c[1], sh.circle.r * s)); }
    }
    out.push({ type: 'path', id, ref: id, d: parts.join(' '), dur: 0.9 });
    const mid = map(LEN / 2, 0);
    const lab: [number, number, 'start' | 'middle'] = p.vertical ? [mid[0] + 16 * Math.max(s, 0.8), mid[1] + 6, 'start'] : [mid[0], mid[1] - 13 * Math.max(s, 0.8), 'middle'];
    out.push({ type: 'text', id: `${id}.lbl`, ref: id, x: r1(lab[0]), y: r1(lab[1]), text: label, size: 17, anchor: lab[2] });
  }

  // wires: drawn automatically once both components they join are on the board
  const edgeInfo = new Map(edges.map((x) => [x.id, x]));
  const endCount = new Map<string, number>();
  const key = (p: Pt) => `${Math.round(p[0])},${Math.round(p[1])}`;
  let w = 0;
  for (const ed of (g.edges || []) as ElkExtendedEdge[]) {
    const info = edgeInfo.get(ed.id)!;
    const a = info.sources[0].split(':')[0], b = info.targets[0].split(':')[0];
    for (const sec of ed.sections || []) {
      const raw: Pt[] = [[sec.startPoint.x, sec.startPoint.y], ...(sec.bendPoints || []).map((q) => [q.x, q.y] as Pt), [sec.endPoint.x, sec.endPoint.y]];
      const pts = raw.map(T);
      const hand = new Hand(`${cid}.w${w}`);
      out.push({ type: 'path', id: `${cid}.w${w++}`, ref: `${cid}.net.${info.net}`, d: hand.L(pts, 0.6), auto: [`${cid}.${a}`, `${cid}.${b}`], dur: 0.5 });
      pts.forEach((q) => endCount.set(key(q), (endCount.get(key(q)) || 0) + 1));
    }
    refs[`${cid}.net.${info.net}`] = info.net === '0' ? 'the ground rail' : `node ${info.net}`;
    const jp = (ed as unknown as { junctionPoints?: { x: number; y: number }[] }).junctionPoints;
    (jp || []).forEach((q, k) => {
      const [x, y] = T([q.x, q.y]);
      out.push({ type: 'dot', id: `${cid}.j${ed.id}_${k}`, x, y, auto: [`${cid}.${a}`, `${cid}.${b}`], ref: `${cid}.net.${info.net}` });
      refs[`${cid}.net.${info.net}`] = info.net === '0' ? 'the ground rail' : `node ${info.net}`;
    });
  }
  return { elements: out, refs };
}
