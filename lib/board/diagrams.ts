/* Accurate, labelled teaching diagrams. The model names a diagram and a few
 * settings; the drawing itself is fixed (anatomy, cells) or computed from the
 * physics (ray diagrams, levers, slopes, waves, field lines, atoms, molecules),
 * so it is right every time and never guessed.
 *
 * Every part is its own element "<id>.<part>" (ref the same), so the lesson can
 * draw parts one by one, point at them, label, shade, spotlight or zoom.
 * With "labels": true (or a list of parts) each part gets a handwritten label
 * with a leader line, drawn together with its part. */
import type { BoardEl, Pt } from '../types';
import { BOARD_W } from '../types';
import { Hand, J, arrowHead, r1 } from './hand';
import { scalePath } from './shapes';
import { KITS } from './kits';

export interface Part {
  name: string;
  label: string;
  /** Path data in the diagram's own frame. */
  d: string;
  closed?: boolean;
  dashed?: boolean;
  thin?: boolean;
  accent?: boolean;
  fill?: boolean;
  /** Where a label's leader line should touch, in frame coordinates. */
  at?: Pt;
  /** Seconds to draw. */
  dur?: number;
  /** Text drawn as part of this part (element letters, F, 2F...). */
  text?: { x: number; y: number; t: string; size?: number; anchor?: 'start' | 'middle' | 'end' }[];
  /** Arrow from/to in frame coordinates (drawn with a head). */
  arrow?: [Pt, Pt];
}
export interface Diagram { w: number; h: number; parts: Part[]; title?: string }

type O = Record<string, unknown>;
const n = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
const f1 = (v: number) => Math.round(v * 10) / 10;
const ell = (cx: number, cy: number, rx: number, ry: number) => `M${f1(cx - rx)} ${f1(cy)} a${f1(rx)} ${f1(ry)} 0 1 0 ${f1(2 * rx)} 0 a${f1(rx)} ${f1(ry)} 0 1 0 ${f1(-2 * rx)} 0`;
const circle = (cx: number, cy: number, r: number) => ell(cx, cy, r, r);
const poly = (p: Pt[], close = false) => p.map((q, i) => `${i ? 'L' : 'M'}${f1(q[0])} ${f1(q[1])}`).join(' ') + (close ? ' Z' : '');
const arrowD = (a: Pt, b: Pt, head = 6) => `M${f1(a[0])} ${f1(a[1])} L${f1(b[0])} ${f1(b[1])} ` + arrowHead(a, b, head);

/* ================= biology ================= */

function heart(): Diagram {
  // Front view, textbook style: the heart's right side is on the viewer's left.
  return {
    w: 224, h: 230,
    parts: [
      { name: 'right_atrium', label: 'right atrium', closed: true, at: [62, 100], d: 'M108 74 L60 70 C30 70 20 100 32 132 L108 132 Z' },
      { name: 'right_ventricle', label: 'right ventricle', closed: true, at: [74, 170], d: 'M32 132 C42 168 80 198 110 216 L108 132 Z' },
      { name: 'left_atrium', label: 'left atrium', closed: true, at: [160, 102], d: 'M112 74 L160 72 C186 72 202 96 194 128 L112 130 Z' },
      { name: 'left_ventricle', label: 'left ventricle', closed: true, at: [154, 168], d: 'M112 130 L194 128 C188 170 150 200 110 216 Z' },
      { name: 'septum', label: 'septum (the wall between the sides)', at: [110, 180], d: 'M110 74 L110 216' },
      { name: 'vena_cava', label: 'vena cava (blood in from the body)', at: [44, 30], d: 'M42 71 L42 12 M58 70 L58 12 M30 116 L8 136 M34 128 L14 148' },
      { name: 'pulmonary_artery', label: 'pulmonary artery (to the lungs)', at: [86, 46], d: 'M80 72 C80 50 90 38 106 32 L120 28 M96 72 C96 58 102 50 114 46 L122 44' },
      { name: 'aorta', label: 'aorta (out to the body)', at: [156, 14], d: 'M114 72 C110 36 128 12 154 12 C178 12 190 28 190 50 M130 72 C128 48 140 32 154 32 C166 32 172 40 172 52' },
      { name: 'pulmonary_veins', label: 'pulmonary veins (from the lungs)', at: [208, 96], d: 'M194 92 L218 86 M196 110 L220 110' },
      { name: 'valves', label: 'valves (one-way doors)', thin: true, at: [70, 132], d: 'M60 127 L70 138 L80 127 M142 125 L152 136 L162 125' },
    ],
  };
}

function heartFlow(): Part[] {
  return [
    { name: 'flow_body_in', label: 'blood from the body', dur: 0.6, d: arrowD([50, 16], [50, 92]) },
    { name: 'flow_right', label: 'to the right ventricle', dur: 0.6, d: arrowD([70, 108], [72, 170]) },
    { name: 'flow_lungs_out', label: 'out to the lungs', dur: 0.6, d: arrowD([94, 190], [90, 60]) },
    { name: 'flow_lungs_in', label: 'back from the lungs', dur: 0.6, d: arrowD([220, 100], [168, 100]) },
    { name: 'flow_left', label: 'to the left ventricle', dur: 0.6, d: arrowD([152, 110], [150, 170]) },
    { name: 'flow_body_out', label: 'out to the body', dur: 0.6, d: arrowD([126, 196], [122, 60]) },
  ].map((p) => ({ ...p, accent: true }));
}

function eye(rays: boolean): Diagram {
  // Side section, light enters from the left.
  const cx = 120, cy = 80, R = 62;
  const arc = (r: number, a1: number, a2: number) => {
    const p = (a: number): Pt => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
    const [x1, y1] = p(a1), [x2, y2] = p(a2);
    const large = Math.abs(a2 - a1) > 180 ? 1 : 0;
    return `M${f1(x1)} ${f1(y1)} A${r} ${r} 0 ${large} 1 ${f1(x2)} ${f1(y2)}`;
  };
  const parts: Part[] = [
    { name: 'sclera', label: 'sclera (white of the eye)', at: [150, 22], d: arc(R, -145, 145) },
    { name: 'cornea', label: 'cornea', at: [44, 60], d: 'M69 44 C50 52 46 70 47 80 C46 90 50 108 69 116' },
    { name: 'iris', label: 'iris (coloured part)', at: [66, 50], d: 'M66 46 L66 64 M66 96 L66 114' },
    { name: 'pupil', label: 'pupil (the hole)', at: [62, 80], dashed: true, d: 'M62 66 L62 94' },
    { name: 'lens', label: 'lens', closed: true, at: [76, 100], d: ell(76, 80, 8, 17) },
    { name: 'retina', label: 'retina (light sensors)', accent: true, at: [176, 48], d: arc(R - 5, -120, 120) },
    { name: 'fovea', label: 'fovea (sharpest vision)', at: [177, 80], d: `${circle(177, 80, 2.4)}`, fill: true },
    { name: 'optic_nerve', label: 'optic nerve (to the brain)', at: [204, 102], d: 'M176 92 L218 108 M180 78 L222 92' },
    { name: 'vitreous', label: 'vitreous humour (clear jelly)', at: [126, 110], dashed: true, thin: true, d: 'M110 100 l0 0.1' },
    { name: 'muscles', label: 'ciliary muscles', thin: true, at: [74, 60], d: 'M70 60 L76 63 M70 100 L76 97' },
  ];
  if (rays) parts.push({ name: 'rays', label: 'light rays', accent: true, at: [20, 64], dur: 1.2, d: 'M4 62 L48 64 L68 66 L177 80 M4 98 L48 96 L68 94 L177 80' });
  return { w: 230, h: 160, parts };
}

function animalCell(): Diagram {
  return {
    w: 220, h: 170,
    parts: [
      { name: 'membrane', label: 'cell membrane', closed: true, at: [24, 64], d: 'M110 8 C160 6 206 30 210 78 C214 124 176 160 120 162 C66 164 14 138 10 90 C6 44 50 10 110 8 Z' },
      { name: 'cytoplasm', label: 'cytoplasm (jelly inside)', at: [60, 130], dashed: true, thin: true, d: 'M60 130 l0 0.1' },
      { name: 'nucleus', label: 'nucleus (holds the DNA)', closed: true, at: [110, 58], d: ell(108, 82, 30, 25) },
      { name: 'nucleolus', label: 'nucleolus', fill: true, at: [114, 86], d: ell(114, 86, 7, 6) },
      { name: 'mitochondria', label: 'mitochondria (make energy)', at: [166, 58], d: `${ell(166, 58, 18, 9)} M152 58 l5 -5 l5 9 l5 -9 l5 9 l5 -8 ${ell(64, 128, 16, 8)} M52 128 l4 -4 l5 8 l5 -8 l5 8 l4 -5` },
      { name: 'er', label: 'endoplasmic reticulum', thin: true, at: [146, 112], d: 'M140 96 q8 6 0 12 t0 12 t0 12 M150 92 q8 6 0 12 t0 12 t0 12' },
      { name: 'golgi', label: 'Golgi body (packs proteins)', thin: true, at: [56, 48], d: 'M40 44 q16 -10 32 0 M42 52 q14 -8 28 0 M44 60 q12 -7 24 0' },
      { name: 'ribosomes', label: 'ribosomes (build proteins)', fill: true, at: [176, 116], d: [[170, 112], [178, 120], [186, 108], [168, 126], [182, 132], [36, 92], [44, 100], [30, 104]].map(([x, y]) => circle(x, y, 1.8)).join(' ') },
      { name: 'vacuole', label: 'vacuole (small store)', closed: true, at: [168, 140], d: ell(160, 140, 11, 8) },
    ],
  };
}

function plantCell(): Diagram {
  return {
    w: 220, h: 170,
    parts: [
      { name: 'wall', label: 'cell wall (stiff outer layer)', closed: true, at: [10, 40], d: 'M14 4 H206 Q216 4 216 14 V156 Q216 166 206 166 H14 Q4 166 4 156 V14 Q4 4 14 4 Z' },
      { name: 'membrane', label: 'cell membrane', closed: true, thin: true, at: [14, 120], d: 'M20 12 H200 Q208 12 208 20 V150 Q208 158 200 158 H20 Q12 158 12 150 V20 Q12 12 20 12 Z' },
      { name: 'vacuole', label: 'vacuole (water store, keeps it firm)', closed: true, at: [120, 92], d: 'M70 40 C110 30 170 34 180 70 C190 110 160 140 110 136 C70 134 54 110 56 84 C58 60 60 44 70 40 Z' },
      { name: 'nucleus', label: 'nucleus', closed: true, at: [38, 36], d: ell(40, 42, 18, 15) },
      { name: 'chloroplasts', label: 'chloroplasts (photosynthesis)', at: [32, 120], d: [[34, 120], [196, 40], [190, 140], [34, 86], [120, 150]].map(([x, y]) => `${ell(x, y, 11, 6)} M${x - 6} ${y} h12 M${x - 3} ${y - 3} v6 M${x + 3} ${y - 3} v6`).join(' ') },
      { name: 'mitochondria', label: 'mitochondria', at: [192, 96], d: `${ell(192, 96, 9, 5)} M186 96 l3 -3 l3 6 l3 -6 l3 3` },
      { name: 'cytoplasm', label: 'cytoplasm', at: [150, 24], dashed: true, thin: true, d: 'M150 24 l0 0.1' },
    ],
  };
}

function neuron(): Diagram {
  return {
    w: 240, h: 130,
    parts: [
      { name: 'cell_body', label: 'cell body', closed: true, at: [44, 50], d: 'M30 52 C28 40 40 34 50 36 C62 38 70 48 68 60 C66 72 54 80 42 76 C32 72 32 62 30 52 Z' },
      { name: 'nucleus', label: 'nucleus', fill: true, at: [49, 57], d: ell(49, 57, 6, 5) },
      { name: 'dendrites', label: 'dendrites (receive signals)', at: [14, 30], d: 'M36 40 L22 22 L12 16 M22 22 L20 8 M30 56 L12 54 L4 46 M12 54 L6 64 M38 74 L26 92 L14 98 M26 92 L28 106 M50 36 L52 18 L46 6 M52 18 L62 8' },
      { name: 'axon', label: 'axon (carries the signal)', at: [120, 64], d: 'M68 60 L200 64' },
      { name: 'myelin', label: 'myelin sheath (speeds it up)', closed: true, at: [104, 52], d: [86, 116, 146, 176].map((x) => `M${x} 56 h22 q4 0 4 4 v1 q0 4 -4 4 h-22 q-4 0 -4 -4 v-1 q0 -4 4 -4 z`).join(' ') },
      { name: 'terminals', label: 'axon terminals (pass it on)', at: [226, 50], d: 'M200 64 L218 46 M224 42 l0 0.1 M200 64 L222 64 M200 64 L216 84 M218 46 a3 3 0 1 0 0.1 0 M222 64 a3 3 0 1 0 0.1 0 M216 84 a3 3 0 1 0 0.1 0' },
      { name: 'signal', label: 'the signal', accent: true, at: [140, 92], dur: 1.4, d: arrowD([74, 92], [196, 94]) },
    ],
  };
}

/* ================= physics (computed) ================= */

function lens(o: O): Diagram {
  // Thin-lens ray diagram, computed with 1/f = 1/u + 1/v (real-is-positive).
  const W = 300, H = 160, ax = 80, lx = 150;
  const concave = String(o.kind ?? o.type ?? '').toLowerCase().startsWith('conc') || String(o.kind) === 'diverging';
  const fpx = Math.max(24, Math.min(70, n(o.focal, 45)));
  const f = concave ? -fpx : fpx;
  const u = Math.max(0.3, Math.min(4, n(o.object, 2.5))) * fpx; // object distance, in focal lengths
  const ho = 32;
  const v = 1 / (1 / f - 1 / u); // image distance (positive: real, other side)
  const m = -v / u;
  const hi = m * ho;
  const ox = lx - u, oy = ax - ho;
  const ix = lx + v, iy = ax - hi;
  const virtual = v < 0;
  const clampX = (x: number) => Math.max(2, Math.min(W - 2, x));
  const parts: Part[] = [
    { name: 'axis', label: 'principal axis', thin: true, at: [W - 14, ax], d: `M2 ${ax} H${W - 2}` },
    {
      name: 'lens', label: concave ? 'concave lens (spreads light)' : 'convex lens (bends light inward)', closed: true, at: [lx + 6, ax - 60],
      d: concave
        ? `M${lx - 9} ${ax - 64} H${lx + 9} Q${lx + 2} ${ax} ${lx + 9} ${ax + 64} H${lx - 9} Q${lx - 2} ${ax} ${lx - 9} ${ax - 64} Z`
        : `M${lx} ${ax - 64} Q${lx + 16} ${ax} ${lx} ${ax + 64} Q${lx - 16} ${ax} ${lx} ${ax - 64} Z`,
    },
    { name: 'focus', label: 'focal points (F)', at: [lx + fpx, ax], d: `M${lx - fpx} ${ax - 4} v8 M${lx + fpx} ${ax - 4} v8 M${lx - 2 * fpx} ${ax - 3} v6 M${lx + 2 * fpx} ${ax - 3} v6`, text: [{ x: lx - fpx, y: ax + 16, t: 'F', anchor: 'middle' as const }, { x: lx + fpx, y: ax + 16, t: 'F', anchor: 'middle' as const }, { x: lx - 2 * fpx, y: ax + 16, t: '2F', anchor: 'middle' as const, size: 13 }, { x: lx + 2 * fpx, y: ax + 16, t: '2F', anchor: 'middle' as const, size: 13 }].filter((t) => t.x > 4 && t.x < W - 4) },
    { name: 'object', label: 'object', at: [ox, oy], d: arrowD([ox, ax], [ox, oy]) },
  ];
  // ray 1: parallel to the axis, then through (or away from) the far focal point
  const r1end: Pt = (() => { const sx = lx, sy = oy; const tx = lx + f, ty = ax; const k = (W - 2 - sx) / (tx - sx || 1); return concave ? [W - 2, sy + ((sy - ty) / (sx - tx)) * (W - 2 - sx)] : [W - 2, sy + (ty - sy) * k]; })();
  // ray 2: through the centre, straight on
  const r2end: Pt = [W - 2, oy + ((ax - oy) / (lx - ox)) * (W - 2 - ox)];
  // ray 3: towards the near focal point, then parallel
  const r3y = (() => { const fx = lx - f; return oy + ((ax - oy) / (fx - ox || 1)) * (lx - ox); })();
  const okY = (y: number) => Math.max(-20, Math.min(H + 20, y));
  parts.push(
    { name: 'ray1', label: 'parallel ray', accent: true, dur: 0.8, at: [lx - 30, oy], d: `M${ox} ${oy} L${lx} ${oy} L${f1(r1end[0])} ${f1(okY(r1end[1]))}` },
    { name: 'ray2', label: 'ray through the centre', accent: true, dur: 0.8, at: [lx + 30, ax + (ax - oy) * 30 / (lx - ox)], d: `M${ox} ${oy} L${f1(r2end[0])} ${f1(okY(r2end[1]))}` },
  );
  if (Math.abs(lx - f - ox) > 6 && Math.abs(r3y - ax) < 90) parts.push({ name: 'ray3', label: 'ray through the focal point', accent: true, dur: 0.8, at: [lx + 40, r3y], d: `M${ox} ${oy} L${lx} ${f1(r3y)} L${W - 2} ${f1(r3y)}` });
  if (virtual) parts.push({ name: 'traceback', label: 'where the rays seem to come from', dashed: true, thin: true, at: [ix, iy], d: `M${lx} ${oy} L${f1(clampX(ix))} ${f1(okY(iy))} M${lx} ${f1(r3y)} L${f1(clampX(ix))} ${f1(r3y)}` });
  if (isFinite(v) && Math.abs(v) < 600) parts.push({ name: 'image', label: virtual ? 'image (virtual, upright)' : hi < 0 ? `image (real, upside down${Math.abs(m) > 1.05 ? ', bigger' : Math.abs(m) < 0.95 ? ', smaller' : ''})` : 'image', dashed: virtual, at: [clampX(ix), okY(iy)], d: arrowD([clampX(ix), ax], [clampX(ix), okY(iy)]) });
  return { w: W, h: H, parts };
}

function lever(o: O): Diagram {
  const W = 300, H = 140, y = 70;
  const fp = Math.max(0.1, Math.min(0.9, n(o.fulcrum, 0.35))); // fulcrum position along the bar
  const x1 = 20, x2 = 280, fx = x1 + (x2 - x1) * fp;
  const load = n(o.load, 100), dl = fx - x1, de = x2 - fx;
  const effort = Math.round((load * dl) / de);
  const metres = Math.max(0.2, n(o.length, 3));
  const m = (px: number) => `${(Math.round((px / (x2 - x1)) * metres * 10) / 10)} m`;
  return {
    w: W, h: H,
    parts: [
      { name: 'bar', label: 'lever (a stiff bar)', at: [(fx + x2) / 2, y - 3], d: `M${x1} ${y - 3} H${x2} V${y + 3} H${x1} Z`, closed: true },
      { name: 'fulcrum', label: 'fulcrum (pivot)', closed: true, at: [fx, y + 28], d: `M${f1(fx)} ${y + 3} L${f1(fx - 16)} ${y + 32} L${f1(fx + 16)} ${y + 32} Z M${f1(fx - 30)} ${y + 32} H${f1(fx + 30)}` },
      { name: 'load', label: `load (${load} N)`, closed: true, at: [x1 + 14, y - 28], d: `M${x1} ${y - 3} V${y - 34} H${x1 + 30} V${y - 3}`, text: [{ x: x1 + 15, y: y - 13, t: `${load} N`, size: 12, anchor: 'middle' }] },
      { name: 'effort', label: `effort (${effort} N)`, at: [x2 - 4, y - 40], d: arrowD([x2 - 6, y - 50], [x2 - 6, y - 6]), text: [{ x: x2 - 12, y: y - 52, t: `${effort} N`, size: 12, anchor: 'end' }] },
      { name: 'load_arm', label: 'load distance', thin: true, at: [(x1 + fx) / 2, y + 48], d: `M${x1} ${y + 44} H${f1(fx)} M${x1} ${y + 40} v8 M${f1(fx)} ${y + 40} v8`, text: [{ x: (x1 + fx) / 2, y: y + 60, t: m(dl), size: 12, anchor: 'middle' }] },
      { name: 'effort_arm', label: 'effort distance', thin: true, at: [(fx + x2) / 2, y + 48], d: `M${f1(fx)} ${y + 44} H${x2} M${x2} ${y + 40} v8`, text: [{ x: (fx + x2) / 2, y: y + 60, t: m(de), size: 12, anchor: 'middle' }] },
    ],
  };
}

function pendulum(o: O): Diagram {
  const W = 200, H = 190, px = 100, py = 14, L = 140;
  const a = (Math.max(5, Math.min(60, n(o.angle, 25))) * Math.PI) / 180;
  const bx = px + L * Math.sin(a), by = py + L * Math.cos(a);
  const sw = (s: number) => [px + L * Math.sin(s * a), py + L * Math.cos(s * a)] as Pt;
  const [lx, ly] = sw(-1);
  return {
    w: W, h: H,
    parts: [
      { name: 'support', label: 'pivot', at: [px, py], d: `M${px - 40} ${py} H${px + 40} M${px - 30} ${py} l-6 -8 M${px - 10} ${py} l-6 -8 M${px + 10} ${py} l-6 -8 M${px + 30} ${py} l-6 -8` },
      { name: 'rest', label: 'rest position', dashed: true, thin: true, at: [px, py + L + 6], d: `M${px} ${py} V${py + L + 10}` },
      { name: 'string', label: 'string', at: [(px + bx) / 2, (py + by) / 2], d: `M${px} ${py} L${f1(bx)} ${f1(by)}` },
      { name: 'bob', label: 'bob (the mass)', closed: true, at: [bx, by], d: circle(bx, by, 11) },
      { name: 'swing', label: 'the swing', dashed: true, thin: true, at: [lx, ly], d: `M${f1(lx)} ${f1(ly)} A${L} ${L} 0 0 0 ${f1(bx)} ${f1(by)}` },
      { name: 'angle', label: 'angle', thin: true, at: [px + 12, py + 40], d: `M${px} ${py + 34} A34 34 0 0 0 ${f1(px + 34 * Math.sin(a))} ${f1(py + 34 * Math.cos(a))}`, text: [{ x: px + 8, y: py + 52, t: `${Math.round((a * 180) / Math.PI)}°`, size: 13 }] },
      { name: 'gravity', label: 'weight (gravity)', accent: true, at: [bx, by + 36], d: arrowD([bx, by + 11], [bx, by + 44]) },
      { name: 'tension', label: 'tension', accent: true, at: [bx - 14, by - 30], d: arrowD([bx, by], [bx - 30 * Math.sin(a), by - 30 * Math.cos(a)]) },
    ],
  };
}

function incline(o: O): Diagram {
  const W = 300, H = 180;
  const deg = Math.max(8, Math.min(60, n(o.angle, 30)));
  const a = (deg * Math.PI) / 180;
  const x0 = 20, y0 = 160, base = 250;
  const top: Pt = [x0 + base, y0 - base * Math.tan(a) > 10 ? y0 - base * Math.tan(a) : 10];
  const len = Math.hypot(top[0] - x0, top[1] - y0);
  const ang = Math.atan2(y0 - top[1], top[0] - x0);
  const along = (t: number, off = 0): Pt => [x0 + Math.cos(ang) * t - Math.sin(ang) * off, y0 - Math.sin(ang) * t - Math.cos(ang) * off];
  const t0 = len * 0.52, bw = 40, bh = 26;
  const c1 = along(t0 - bw / 2), c2 = along(t0 + bw / 2), c3 = along(t0 + bw / 2, bh), c4 = along(t0 - bw / 2, bh);
  const ctr = along(t0, bh / 2);
  const g = 40;
  const nrm: Pt = [ctr[0] - Math.sin(ang) * g, ctr[1] - Math.cos(ang) * g];
  const fr: Pt = [ctr[0] + Math.cos(ang) * 40, ctr[1] - Math.sin(ang) * 40];
  return {
    w: W, h: H,
    parts: [
      { name: 'ramp', label: 'the slope', closed: true, at: [x0 + base * 0.7, y0 - 2], d: poly([[x0, y0], [top[0], y0], top], true) },
      { name: 'angle', label: `angle (${Math.round(deg)}°)`, thin: true, at: [x0 + 40, y0 - 8], d: `M${x0 + 34} ${y0} A34 34 0 0 0 ${f1(x0 + 34 * Math.cos(ang))} ${f1(y0 - 34 * Math.sin(ang))}`, text: [{ x: x0 + 42, y: y0 - 6, t: `${Math.round(deg)}°`, size: 13 }] },
      { name: 'block', label: 'block', closed: true, at: ctr, d: poly([c1, c2, c3, c4], true) },
      { name: 'weight', label: 'weight (straight down)', accent: true, at: [ctr[0], ctr[1] + g], d: arrowD(ctr, [ctr[0], ctr[1] + g]) },
      { name: 'normal', label: 'normal force (the slope pushes back)', accent: true, at: nrm, d: arrowD(ctr, nrm) },
      { name: 'friction', label: 'friction (up the slope)', accent: true, at: fr, d: arrowD(ctr, fr) },
      { name: 'pull', label: 'pull down the slope', dashed: true, at: [ctr[0] - Math.cos(ang) * 40, ctr[1] + Math.sin(ang) * 40], d: arrowD(ctr, [ctr[0] - Math.cos(ang) * 40, ctr[1] + Math.sin(ang) * 40]) },
    ],
  };
}

function wave(o: O): Diagram {
  const W = 300, H = 140, y = 70;
  const cycles = Math.max(1, Math.min(5, n(o.cycles, 2.5)));
  const A = Math.max(10, Math.min(55, n(o.amplitude, 40)));
  const lam = (W - 20) / cycles;
  const pts: Pt[] = [];
  for (let x = 10; x <= W - 10; x += 3) pts.push([x, y - A * Math.sin(((x - 10) / lam) * 2 * Math.PI)]);
  const crestX = 10 + lam / 4, troughX = 10 + (3 * lam) / 4;
  return {
    w: W, h: H,
    parts: [
      { name: 'rest', label: 'rest line', dashed: true, thin: true, at: [W - 16, y], d: `M10 ${y} H${W - 10}` },
      { name: 'wave', label: 'the wave', dur: 1.2, at: [10 + lam * 1.1, y - A * Math.sin(1.1 * 2 * Math.PI)], d: poly(pts) },
      { name: 'crest', label: 'crest', fill: true, at: [crestX, y - A], d: circle(crestX, y - A, 2.6) },
      { name: 'trough', label: 'trough', fill: true, at: [troughX, y + A], d: circle(troughX, y + A, 2.6) },
      { name: 'wavelength', label: 'wavelength', accent: true, at: [crestX + lam / 2, y - A - 12], d: `M${f1(crestX)} ${y - A - 10} H${f1(crestX + lam)} M${f1(crestX)} ${y - A - 14} v8 M${f1(crestX + lam)} ${y - A - 14} v8` },
      { name: 'amplitude', label: 'amplitude', accent: true, at: [crestX + 6, y - A / 2], d: arrowD([crestX, y], [crestX, y - A + 3], 5) },
    ],
  };
}

function magnet(): Diagram {
  // Bar magnet field lines, traced from a dipole field (two poles), so the shape is right.
  const W = 300, H = 200, cx = 150, cy = 100, hl = 30;
  const N: Pt = [cx + hl - 4, cy], S: Pt = [cx - hl + 4, cy];
  const field = (p: Pt): Pt => {
    const f = (q: Pt, s: number): Pt => { const dx = p[0] - q[0], dy = p[1] - q[1], r = Math.max(4, Math.hypot(dx, dy)); return [(s * dx) / r ** 3, (s * dy) / r ** 3]; };
    const a = f(N, 1), b = f(S, -1);
    return [a[0] + b[0], a[1] + b[1]];
  };
  const lines: string[] = [];
  for (const k of [-150, -118, -90, -62, -36, -12, 12, 36, 62, 90, 118, 150]) {
    const ang = (k * Math.PI) / 180;
    let p: Pt = [N[0] + 14 * Math.cos(ang), N[1] + 14 * Math.sin(ang)];
    const pts: Pt[] = [p];
    for (let i = 0; i < 1400; i++) {
      const F = field(p), m = Math.hypot(F[0], F[1]) || 1;
      p = [p[0] + (F[0] / m) * 1.5, p[1] + (F[1] / m) * 1.5];
      if (p[0] < 2 || p[0] > W - 2 || p[1] < 2 || p[1] > H - 2) break;
      if (Math.hypot(p[0] - S[0], p[1] - S[1]) < 12 || (Math.abs(p[0] - cx) < hl && Math.abs(p[1] - cy) < 12)) break;
      if (i % 3 === 0) pts.push(p);
    }
    if (pts.length > 4) lines.push(poly(pts));
  }
  return {
    w: W, h: H,
    parts: [
      { name: 'magnet', label: 'bar magnet', closed: true, at: [cx, cy + 14], d: `M${cx - hl} ${cy - 12} H${cx + hl} V${cy + 12} H${cx - hl} Z M${cx} ${cy - 12} V${cy + 12}`, text: [{ x: cx + hl / 2, y: cy + 6, t: 'N', size: 16, anchor: 'middle' }, { x: cx - hl / 2, y: cy + 6, t: 'S', size: 16, anchor: 'middle' }] },
      { name: 'field', label: 'field lines (N to S)', thin: true, dur: 1.4, at: [cx, 30], d: lines.join(' ') },
      { name: 'direction', label: 'direction of the field', accent: true, at: [cx, 24], d: arrowD([cx - 8, cy - 58], [cx + 8, cy - 58], 5) + ' ' + arrowD([cx - 8, cy + 58], [cx + 8, cy + 58], 5) },
    ],
  };
}

/* ================= chemistry (computed) ================= */

const ELEMENTS = ['H', 'He', 'Li', 'Be', 'B', 'C', 'N', 'O', 'F', 'Ne', 'Na', 'Mg', 'Al', 'Si', 'P', 'S', 'Cl', 'Ar', 'K', 'Ca'];
const ELEMENT_NAMES = ['hydrogen', 'helium', 'lithium', 'beryllium', 'boron', 'carbon', 'nitrogen', 'oxygen', 'fluorine', 'neon', 'sodium', 'magnesium', 'aluminium', 'silicon', 'phosphorus', 'sulfur', 'chlorine', 'argon', 'potassium', 'calcium'];

function atom(o: O): Diagram {
  const raw = String(o.element ?? o.z ?? 'C').trim();
  let z = typeof o.z === 'number' ? o.z : ELEMENTS.findIndex((e) => e.toLowerCase() === raw.toLowerCase()) + 1;
  if (z <= 0) z = ELEMENT_NAMES.indexOf(raw.toLowerCase()) + 1;
  z = Math.max(1, Math.min(20, z || 6));
  const shells: number[] = [];
  let left = z;
  for (const cap of [2, 8, 8, 2]) { const k = Math.min(cap, left); if (k) shells.push(k); left -= k; }
  const W = 220, H = 220, c = 110;
  const parts: Part[] = [{ name: 'nucleus', label: `nucleus (${z} protons)`, closed: true, at: [c + 14, c - 10], d: circle(c, c, 16), text: [{ x: c, y: c + 5, t: `${z}+`, size: 14, anchor: 'middle' }] }];
  shells.forEach((k, i) => {
    const r = 34 + i * 24;
    const dots = [...Array(k)].map((_, j) => { const a = (j / k) * 2 * Math.PI - Math.PI / 2 + i * 0.4; return circle(c + r * Math.cos(a), c + r * Math.sin(a), 4); }).join(' ');
    parts.push({ name: `shell${i + 1}`, label: `shell ${i + 1} (${k} electron${k > 1 ? 's' : ''})`, thin: true, at: [c + r * 0.7, c - r * 0.7], d: circle(c, c, r) });
    parts.push({ name: `electrons${i + 1}`, label: i === shells.length - 1 ? 'outer electrons' : `electrons in shell ${i + 1}`, fill: true, at: [c, c - r], d: dots });
  });
  return { w: W, h: H, parts, title: `${ELEMENT_NAMES[z - 1]} (${ELEMENTS[z - 1]})` };
}

/** 2D layouts (bond angles drawn true where it matters). Atoms: [element, x, y]; bonds: [a, b, order]. */
const MOLECULES: Record<string, { atoms: [string, number, number][]; bonds: [number, number, number][]; name: string }> = {
  h2o: { name: 'water', atoms: [['O', 100, 60], ['H', 100 - 48 * Math.sin(0.911), 60 + 48 * Math.cos(0.911)], ['H', 100 + 48 * Math.sin(0.911), 60 + 48 * Math.cos(0.911)]], bonds: [[0, 1, 1], [0, 2, 1]] },
  co2: { name: 'carbon dioxide', atoms: [['O', 40, 70], ['C', 100, 70], ['O', 160, 70]], bonds: [[0, 1, 2], [1, 2, 2]] },
  ch4: { name: 'methane', atoms: [['C', 100, 75], ['H', 100, 25], ['H', 54, 100], ['H', 146, 100], ['H', 100, 122]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1], [0, 4, 1]] },
  nh3: { name: 'ammonia', atoms: [['N', 100, 55], ['H', 56, 92], ['H', 100, 108], ['H', 144, 92]], bonds: [[0, 1, 1], [0, 2, 1], [0, 3, 1]] },
  o2: { name: 'oxygen', atoms: [['O', 70, 70], ['O', 130, 70]], bonds: [[0, 1, 2]] },
  n2: { name: 'nitrogen', atoms: [['N', 70, 70], ['N', 130, 70]], bonds: [[0, 1, 3]] },
  h2: { name: 'hydrogen', atoms: [['H', 76, 70], ['H', 124, 70]], bonds: [[0, 1, 1]] },
  hcl: { name: 'hydrogen chloride', atoms: [['H', 70, 70], ['Cl', 130, 70]], bonds: [[0, 1, 1]] },
  c2h5oh: { name: 'ethanol', atoms: [['C', 70, 75], ['C', 120, 75], ['O', 165, 55], ['H', 200, 70], ['H', 70, 30], ['H', 30, 90], ['H', 70, 120], ['H', 120, 30], ['H', 120, 120]], bonds: [[0, 1, 1], [1, 2, 1], [2, 3, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1], [1, 7, 1], [1, 8, 1]] },
  c6h6: { name: 'benzene', atoms: [...[...Array(6)].map((_, i) => ['C', 110 + 38 * Math.cos((i * Math.PI) / 3 - Math.PI / 2), 80 + 38 * Math.sin((i * Math.PI) / 3 - Math.PI / 2)] as [string, number, number]), ...[...Array(6)].map((_, i) => ['H', 110 + 70 * Math.cos((i * Math.PI) / 3 - Math.PI / 2), 80 + 70 * Math.sin((i * Math.PI) / 3 - Math.PI / 2)] as [string, number, number])], bonds: [...[...Array(6)].map((_, i) => [i, (i + 1) % 6, i % 2 ? 1 : 2] as [number, number, number]), ...[...Array(6)].map((_, i) => [i, i + 6, 1] as [number, number, number])] },
  nacl: { name: 'sodium chloride (salt crystal)', atoms: [...Array(9)].map((_, i) => [i % 2 ? 'Cl' : 'Na', 50 + (i % 3) * 50, 30 + Math.floor(i / 3) * 50] as [string, number, number]), bonds: [[0, 1, 1], [1, 2, 1], [3, 4, 1], [4, 5, 1], [6, 7, 1], [7, 8, 1], [0, 3, 1], [3, 6, 1], [1, 4, 1], [4, 7, 1], [2, 5, 1], [5, 8, 1]] },
};
const MOL_ALIAS: Record<string, string> = { water: 'h2o', 'carbon dioxide': 'co2', methane: 'ch4', ammonia: 'nh3', oxygen: 'o2', nitrogen: 'n2', hydrogen: 'h2', ethanol: 'c2h5oh', alcohol: 'c2h5oh', benzene: 'c6h6', salt: 'nacl', 'sodium chloride': 'nacl', 'hydrochloric acid': 'hcl', 'hydrogen chloride': 'hcl' };

function molecule(o: O): Diagram {
  const key = String(o.formula ?? o.name ?? 'h2o').toLowerCase().replace(/[\s_]+/g, ' ').trim();
  const m = MOLECULES[key.replace(/ /g, '')] ?? MOLECULES[MOL_ALIAS[key] ?? ''] ?? MOLECULES.h2o;
  const R = (e: string) => (e === 'H' ? 11 : e.length > 1 ? 17 : 15);
  const parts: Part[] = [];
  m.bonds.forEach(([a, b, k], i) => {
    const [, x1, y1] = m.atoms[a], [, x2, y2] = m.atoms[b];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const s1 = R(m.atoms[a][0]), s2 = R(m.atoms[b][0]);
    const p1: Pt = [x1 + (dx / L) * s1, y1 + (dy / L) * s1], p2: Pt = [x2 - (dx / L) * s2, y2 - (dy / L) * s2];
    const offs = k === 1 ? [0] : k === 2 ? [-3, 3] : [-5, 0, 5];
    parts.push({ name: `bond${i + 1}`, label: k === 1 ? 'single bond (a shared pair of electrons)' : k === 2 ? 'double bond (two shared pairs)' : 'triple bond (three shared pairs)', at: [(x1 + x2) / 2, (y1 + y2) / 2], dur: 0.4, d: offs.map((off) => `M${f1(p1[0] + nx * off)} ${f1(p1[1] + ny * off)} L${f1(p2[0] + nx * off)} ${f1(p2[1] + ny * off)}`).join(' ') });
  });
  const counts: Record<string, number> = {};
  m.atoms.forEach(([e, x, y]) => {
    counts[e] = (counts[e] || 0) + 1;
    const name = ELEMENT_NAMES[ELEMENTS.indexOf(e)] ?? e;
    parts.push({ name: `${e.toLowerCase()}${counts[e]}`, label: `${name} atom`, closed: true, at: [x, y - R(e)], dur: 0.4, d: circle(x, y, R(e)), text: [{ x, y: y + 5, t: e, size: e === 'H' ? 13 : 15, anchor: 'middle' }] });
  });
  if (key.replace(/ /g, '') === 'h2o' || MOL_ALIAS[key] === 'h2o') {
    const [, ox, oy] = m.atoms[0];
    parts.push({ name: 'angle', label: 'bond angle', thin: true, at: [ox, oy + 40], d: `M${f1(ox - 22 * Math.sin(0.911))} ${f1(oy + 22 * Math.cos(0.911))} A22 22 0 0 0 ${f1(ox + 22 * Math.sin(0.911))} ${f1(oy + 22 * Math.cos(0.911))}`, text: [{ x: ox, y: oy + 44, t: '104.5°', size: 12, anchor: 'middle' }] });
  }
  const xs = m.atoms.map((a) => a[1]), ys = m.atoms.map((a) => a[2]);
  const pad = 22, mx = Math.min(...xs) - pad, my = Math.min(...ys) - pad;
  // shift into a frame that starts at 0,0
  return {
    w: Math.max(...xs) - mx + pad, h: Math.max(...ys) - my + pad, title: m.name,
    parts: parts.map((p) => ({ ...p, d: scalePath(p.d, -mx, -my, 1, 1), at: p.at ? [p.at[0] - mx, p.at[1] - my] : undefined, text: p.text?.map((t) => ({ ...t, x: t.x - mx, y: t.y - my })) })),
  };
}

/* ================= registry and placement ================= */

const DIAGRAMS: Record<string, (o: O) => Diagram> = {
  heart: (o) => { const d = heart(); if (o.flow) d.parts.push(...heartFlow()); return d; },
  eye: (o) => eye(o.rays !== false),
  animal_cell: animalCell, cell: animalCell, plant_cell: plantCell, neuron: neuron, nerve_cell: neuron,
  lens: lens, ray_diagram: lens, lever: lever, seesaw: lever, pendulum: pendulum, incline: incline, ramp: incline, slope: incline,
  wave: wave, magnet: magnet, magnetic_field: magnet, atom: atom, bohr_atom: atom, molecule: molecule,
  ...KITS,
};
export const DIAGRAM_NAMES = Object.keys(DIAGRAMS);

/** The named parts of a diagram (id suffix and what it is called), so the narration can be tied to them. */
export function diagramParts(s: O): { name: string; label: string }[] {
  const key = String(s.name ?? s.diagram ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const make = DIAGRAMS[key];
  if (!make) return [];
  try { return make(s).parts.map((p) => ({ name: p.name, label: p.label })); } catch { return []; }
}

/**
 * Build a diagram into board elements. `labels` true labels every part; a list labels only those.
 */
export function diagramElements(s: O, id: string, ref?: string): BoardEl[] | null {
  const key = String(s.name ?? s.diagram ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');
  const make = DIAGRAMS[key];
  if (!make) return null;
  const dg = make(s);
  const x = n(s.x, 12), y = n(s.y, 40), w = n(s.w, BOARD_W - 24), h = n(s.h, 260);
  const want = s.labels === true ? new Set(dg.parts.map((p) => p.name)) : new Set((Array.isArray(s.labels) ? s.labels : []).map((v) => String(v)));
  const labelled = dg.parts.filter((p) => want.has(p.name) && p.at);
  // labels sit in side columns: the drawing shrinks just enough to leave room for the longest label on each side
  const short = (p: Part) => p.label.replace(/\s*\(.*\)$/, '');
  // long labels wrap onto two lines so the side columns stay narrow on a portrait board
  const lines = (t: string): string[] => {
    if (t.length <= 11) return [t];
    const words = t.split(' ');
    let best = [t], score = 1e9;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
      const sc = Math.max(a.length, b.length);
      if (sc < score) { score = sc; best = [a, b]; }
    }
    return best;
  };
  // wide drawings (ray diagrams, levers, waves) label in place; tall ones use side columns
  const inline = dg.w / dg.h >= 1.6;
  const roughL = inline ? [] : labelled.filter((p) => p.at![0] < dg.w / 2), roughR = inline ? [] : labelled.filter((p) => p.at![0] >= dg.w / 2);
  const colW = (list: Part[]) => (list.length ? Math.min(w * 0.26, Math.max(...list.map((p) => Math.max(...lines(short(p)).map((l) => l.length)))) * 6.2 + 14) : 0);
  const sideL = colW(roughL), sideR = colW(roughR);
  const k = Math.min((w - sideL - sideR) / dg.w, h / dg.h);
  const dw = dg.w * k, dh = dg.h * k;
  const ox = x + sideL + (w - sideL - sideR - dw) / 2, oy = y + (h - dh) / 2;
  const P = (p: Pt): Pt => [ox + p[0] * k, oy + p[1] * k];
  const hand = new Hand(id);
  const out: BoardEl[] = [];
  for (const p of dg.parts) {
    const pid = `${id}.${p.name}`;
    let d = scalePath(p.d, ox, oy, k, k);
    if (!d) continue;
    if (!p.fill) d = wobble(d, hand);
    out.push({ type: 'path', id: pid, ref: pid, d, ...(p.fill ? { fill: true } : {}), ...(p.closed ? { closed: true } : {}), ...(p.dashed ? { dashed: true } : {}), ...(p.thin ? { thin: true } : {}), ...(p.accent ? { accent: true } : {}), dur: p.dur ?? 0.7 });
    (p.text || []).forEach((t, i) => { const [tx, ty] = P([t.x, t.y]); out.push({ type: 'text', id: `${pid}.x${i}`, ref: pid, x: r1(tx), y: r1(ty), text: t.t, size: Math.max(11, (t.size ?? 15) * Math.min(1.25, Math.max(0.8, k))), anchor: t.anchor, auto: [pid] }); });
  }
  // labels: left column for parts on the left half, right column for the rest, spread so they don't touch
  const cols: { L: { p: Part; at: Pt }[]; R: { p: Part; at: Pt }[] } = { L: [], R: [] };
  if (!inline) labelled.forEach((p) => { const at = P(p.at!); (p.at![0] < dg.w / 2 ? cols.L : cols.R).push({ p, at }); });
  else {
    const used: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (const p of labelled) {
      const at = P(p.at!);
      const t = short(p), tw = t.length * 7 + 4;
      const tries: [number, number, 'start' | 'end'][] = [[10, -12, 'start'], [-10, -12, 'end'], [10, 22, 'start'], [-10, 22, 'end'], [10, -30, 'start'], [-10, 30, 'end']];
      let pick = tries[0];
      for (const tr of tries) {
        const x1 = tr[2] === 'start' ? at[0] + tr[0] : at[0] + tr[0] - tw;
        const b = { x1, y1: at[1] + tr[1] - 14, x2: x1 + tw, y2: at[1] + tr[1] + 4 };
        if (b.x1 >= 4 && b.x2 <= BOARD_W - 4 && !used.some((u) => b.x1 < u.x2 && b.x2 > u.x1 && b.y1 < u.y2 && b.y2 > u.y1)) { pick = tr; used.push(b); break; }
      }
      const pid = `${id}.${p.name}`;
      const tx = at[0] + pick[0], ty = at[1] + pick[1];
      out.push({ type: 'path', id: `${pid}.lead`, ref: pid, d: J(hand.L([[tx - (pick[2] === 'start' ? 3 : -3), ty - 4], at], 0.3), `M${r1(at[0] + 2)} ${r1(at[1])} a2 2 0 1 0 -4 0 a2 2 0 1 0 4 0`), thin: true, dur: 0.3, auto: [pid] });
      out.push({ type: 'text', id: `${pid}.lbl`, ref: pid, x: r1(tx), y: r1(ty), text: t, size: 15, anchor: pick[2], auto: [pid] });
    }
  }
  for (const [colName, list] of Object.entries(cols) as ['L' | 'R', { p: Part; at: Pt }[]][]) {
    list.sort((a, b) => a.at[1] - b.at[1]);
    let lastY = -1e9;
    for (const { p, at } of list) {
      const ls = lines(short(p));
      const ly = Math.max(at[1] + 4, lastY + 8 + ls.length * 15);
      lastY = ly + (ls.length - 1) * 15;
      const left = colName === 'L';
      const tx = left ? ox - 8 : ox + dw + 8;
      const pid = `${id}.${p.name}`;
      const end: Pt = [left ? tx + 4 : tx - 4, ly - 5];
      out.push({ type: 'path', id: `${pid}.lead`, ref: pid, d: J(hand.L([end, at], 0.4), `M${r1(at[0] + 2)} ${r1(at[1])} a2 2 0 1 0 -4 0 a2 2 0 1 0 4 0`), thin: true, dur: 0.4, auto: [pid] });
      ls.forEach((t, i) => out.push({ type: 'text', id: `${pid}.lbl${i ? i + 1 : ''}`, ref: pid, x: r1(tx), y: r1(ly + i * 15), text: t, size: 15, anchor: left ? 'end' : 'start', auto: [pid] }));
    }
  }
  if (dg.title && s.title !== false) out.push({ type: 'text', id: `${id}.title`, ref: id, x: r1(x + w / 2), y: r1(Math.max(18, y - 6)), text: dg.title, size: 18, anchor: 'middle', auto: [`${id}.${dg.parts[0].name}`] });
  return out;
}

/** A light chalk wobble on straight segments, so computed drawings don't look machine-made. */
function wobble(d: string, hand: Hand) {
  return d.replace(/L(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `L${r1(+a + hand.jt(0.35))} ${r1(+b + hand.jt(0.35))}`);
}
