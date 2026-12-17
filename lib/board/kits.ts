/* More ready-made drawings: body parts, a blood vessel that can squeeze or open, chemistry, economics,
 * earth science and maths. Same format as diagrams.ts (parts in a frame; each part is "<id>.<part>").
 * Drawings whose settings only change numbers (vessel width, supply/demand shifts) keep the same path
 * shape, so scene.board.morph can ease one into the other. */
import type { Pt } from '../types';
import type { Diagram } from './diagrams';
import { arrowHead } from './hand';

type O = Record<string, unknown>;
const n = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
const f = (v: number) => Math.round(v * 10) / 10;
const ell = (cx: number, cy: number, rx: number, ry: number) => `M${f(cx - rx)} ${f(cy)} a${f(rx)} ${f(ry)} 0 1 0 ${f(2 * rx)} 0 a${f(rx)} ${f(ry)} 0 1 0 ${f(-2 * rx)} 0`;
const circ = (cx: number, cy: number, r: number) => ell(cx, cy, r, r);
const arrow = (a: Pt, b: Pt) => `M${f(a[0])} ${f(a[1])} L${f(b[0])} ${f(b[1])} ` + arrowHead(a, b, 6);

/* ---------- body ---------- */

function head(o: O): Diagram {
  const parts: Diagram['parts'] = [
    { name: 'skull', label: 'skull', at: [200, 60], d: 'M60 120 C56 60 100 16 150 16 C206 16 240 60 234 116 C230 150 216 170 210 190 L212 286' },
    { name: 'face', label: 'face', at: [40, 164], d: 'M60 120 L38 160 Q34 170 46 172 L58 174 L56 188 Q54 194 62 196 L56 206 Q50 222 70 240 Q92 252 120 250 L160 262 L162 286' },
    { name: 'palate', label: 'roof of the mouth (palate)', at: [105, 180], d: 'M60 188 Q106 172 150 190' },
    { name: 'tongue', label: 'tongue', at: [104, 212], d: 'M62 206 Q106 226 146 206' },
    { name: 'brain', label: 'brain', closed: true, at: [150, 60], d: 'M96 80 C88 50 118 32 152 36 C190 32 214 58 206 84 C212 106 186 122 154 116 C124 124 90 108 96 80Z' },
    { name: 'folds', label: 'brain folds', thin: true, d: 'M114 58 q12 -8 22 2 M150 50 q16 -6 26 6 M110 90 q14 10 26 -2 M158 92 q14 6 28 -4' },
    { name: 'nerve', label: 'nerve to the brain', accent: true, at: [126, 152], d: 'M108 182 C122 160 132 140 140 118' },
  ];
  if (o.pain) parts.push({ name: 'pain', label: 'pain signal', thin: true, at: [222, 40], d: 'M214 40 l14 -10 l-4 12 l14 -8 M220 70 l16 -2 l-8 8 l16 -2' });
  return { w: 260, h: 300, parts };
}

/** A blood vessel from the side. state: narrow | normal | wide, or width 0..1. Same shape in every state, so it can morph. */
function vessel(o: O): Diagram {
  const st = String(o.state ?? '');
  const wd = st === 'narrow' || st === 'squeezed' || st === 'constricted' ? 0 : st === 'wide' || st === 'open' || st === 'dilated' ? 1 : n(o.width, 0.4);
  const h = 7 + 21 * Math.max(0, Math.min(1, wd)), cy = 60, r = 2.5 + h * 0.25;
  let cells = '';
  for (let i = 0; i < 5; i++) cells += circ(30 + i * 60, cy + (i % 2 ? -1 : 1) * h * 0.3, r);
  return {
    w: 300, h: 120,
    parts: [
      { name: 'wall_top', label: 'vessel wall', at: [75, cy - h], d: `M0 ${f(cy - h)} Q75 ${f(cy - h - 3)} 150 ${f(cy - h)} Q225 ${f(cy - h + 3)} 300 ${f(cy - h)}` },
      { name: 'wall_bottom', label: 'vessel wall', d: `M0 ${f(cy + h)} Q75 ${f(cy + h + 3)} 150 ${f(cy + h)} Q225 ${f(cy + h - 3)} 300 ${f(cy + h)}` },
      { name: 'blood', label: 'blood cells', at: [90, cy + h * 0.3], d: cells },
      { name: 'flow', label: 'blood flow', thin: true, at: [60, cy + h + 14], d: arrow([30, f(cy + h + 14)], [100, f(cy + h + 14)]) },
    ],
  };
}

function lungs(): Diagram {
  return {
    w: 240, h: 260,
    parts: [
      { name: 'trachea', label: 'windpipe (trachea)', at: [112, 40], d: 'M112 10 L112 90 M128 10 L128 90' },
      { name: 'bronchi', label: 'airways (bronchi)', at: [92, 104], d: 'M112 90 Q100 100 84 112 M128 90 Q140 100 156 112' },
      { name: 'right_lung', label: 'right lung', closed: true, at: [50, 130], d: 'M92 70 C50 80 24 140 28 200 C30 236 60 248 90 240 C104 236 108 200 108 150 C108 110 104 84 92 70Z' },
      { name: 'left_lung', label: 'left lung', closed: true, at: [196, 130], d: 'M148 70 C190 80 216 130 212 190 C210 226 190 236 168 232 C146 228 132 200 132 150 C132 110 136 84 148 70Z' },
      { name: 'alveoli', label: 'air sacs (alveoli)', thin: true, at: [60, 190], d: circ(50, 180, 7) + circ(64, 172, 7) + circ(66, 190, 7) + circ(52, 197, 7) + circ(80, 182, 7) },
      { name: 'diaphragm', label: 'diaphragm (the breathing muscle)', thin: true, at: [120, 232], d: 'M24 250 Q120 218 216 250' },
    ],
  };
}

function digestive(): Diagram {
  return {
    w: 220, h: 300,
    parts: [
      { name: 'gullet', label: 'gullet (oesophagus)', at: [100, 40], d: 'M92 10 L92 84 Q94 104 110 112 M108 10 L108 80 Q108 90 116 98' },
      { name: 'liver', label: 'liver', closed: true, at: [50, 112], d: 'M22 100 C40 84 90 90 104 104 C96 130 60 146 26 130 C14 120 14 108 22 100Z' },
      { name: 'stomach', label: 'stomach', closed: true, at: [150, 152], d: 'M104 100 C60 100 56 160 88 190 C120 214 168 196 168 160 C168 130 140 124 128 112 Z' },
      { name: 'small_intestine', label: 'small intestine (absorbs food)', thin: true, at: [104, 244], d: 'M70 214 C100 226 130 220 150 232 C130 246 90 240 70 252 C100 262 140 258 160 266' },
      { name: 'large_intestine', label: 'large intestine', at: [196, 250], d: 'M52 200 L52 282 L190 282 L190 206 L150 206' },
    ],
  };
}

function ear(): Diagram {
  return {
    w: 260, h: 200,
    parts: [
      { name: 'outer_ear', label: 'outer ear', at: [24, 110], d: 'M70 60 C30 40 6 90 24 130 C34 152 58 150 62 170' },
      { name: 'canal', label: 'ear canal', at: [100, 96], d: 'M70 96 L130 96 M70 118 L130 118' },
      { name: 'eardrum', label: 'eardrum', accent: true, at: [132, 107], d: 'M130 90 Q138 107 130 124' },
      { name: 'bones', label: 'tiny bones', thin: true, at: [150, 100], d: 'M138 100 l12 -4 l8 8 l12 -2' },
      { name: 'cochlea', label: 'cochlea (turns sound to signals)', closed: true, at: [176, 126], d: 'M200 110 C200 80 160 80 160 108 C160 132 192 134 192 112 C192 98 174 98 176 110' },
      { name: 'nerve', label: 'nerve to the brain', accent: true, at: [226, 66], d: 'M200 112 L236 84 L250 40' },
    ],
  };
}

function skin(): Diagram {
  return {
    w: 260, h: 220,
    parts: [
      { name: 'epidermis', label: 'outer layer (epidermis)', closed: true, at: [230, 53], d: 'M10 40 L250 40 L250 66 L10 66Z' },
      { name: 'dermis', label: 'inner layer (dermis)', closed: true, at: [230, 100], d: 'M10 66 L250 66 L250 140 L10 140Z' },
      { name: 'fat', label: 'fat layer', closed: true, at: [230, 170], d: 'M10 140 L250 140 L250 200 L10 200Z' },
      { name: 'hair', label: 'hair', at: [80, 16], d: 'M80 40 C84 20 78 8 70 0 M80 40 L80 108 C80 122 96 122 96 108 L96 40' },
      { name: 'sweat_gland', label: 'sweat gland', thin: true, at: [168, 112], d: 'M170 40 L170 100 C150 104 180 112 160 118 C150 124 190 126 176 134' },
      { name: 'nerve_ending', label: 'nerve ending (feels touch)', accent: true, at: [208, 100], d: 'M210 140 L210 76' },
      { name: 'vessel', label: 'blood vessel', thin: true, at: [60, 160], d: 'M20 160 Q60 150 100 160 Q140 170 180 160' },
    ],
  };
}

function plant(): Diagram {
  return {
    w: 260, h: 300,
    parts: [
      { name: 'soil', label: 'soil', thin: true, at: [30, 250], d: 'M10 250 L250 250' },
      { name: 'roots', label: 'roots', at: [130, 280], d: 'M130 250 L116 280 M130 250 L130 290 M130 250 L146 278 M122 266 L104 274' },
      { name: 'stem', label: 'stem', at: [130, 225], d: 'M130 250 L130 110' },
      { name: 'leaf_left', label: 'leaf', closed: true, at: [92, 160], d: 'M130 190 C90 190 64 160 60 130 C98 130 126 150 130 190Z' },
      { name: 'leaf_right', label: 'leaf', closed: true, at: [168, 130], d: 'M130 150 C170 150 196 120 200 90 C162 90 134 110 130 150Z' },
      { name: 'sun', label: 'sunlight', at: [220, 40], d: circ(220, 40, 14) + ' M220 14 L220 6 M220 66 L220 74 M194 40 L186 40 M246 40 L254 40 M202 22 L196 16 M238 58 L244 64 M238 22 L244 16 M202 58 L196 64' },
      { name: 'light', label: 'light', thin: true, at: [190, 94], d: arrow([210, 62], [184, 92]) },
      { name: 'water', label: 'water goes up', accent: true, at: [146, 225], d: arrow([146, 270], [146, 200]) },
      { name: 'co2_in', label: 'carbon dioxide in', thin: true, at: [60, 110], d: arrow([14, 84], [56, 120]) },
      { name: 'o2_out', label: 'oxygen out', thin: true, at: [210, 134], d: arrow([192, 124], [240, 150]) },
    ],
  };
}

/* ---------- chemistry ---------- */

function states(): Diagram {
  const dots = (x0: number, kind: 'solid' | 'liquid' | 'gas') => {
    let d = '';
    if (kind === 'solid') for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) d += circ(x0 + 18 + i * 21, 30 + j * 21, 7);
    else if (kind === 'liquid') for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) d += circ(x0 + 16 + i * 22 + (j % 2) * 8 + (i * 3) % 5, 66 + j * 20 + (i % 2) * 5, 7);
    else [[24, 30], [68, 22], [50, 62], [20, 96], [76, 84], [46, 112], [84, 114]].forEach(([x, y]) => (d += circ(x0 + x, y, 6)));
    return d;
  };
  const box = (x0: number) => `M${x0} 10 L${x0 + 100} 10 L${x0 + 100} 130 L${x0} 130 Z`;
  return {
    w: 330, h: 160,
    parts: [
      { name: 'solid', label: 'solid', closed: true, at: [50, 70], d: box(0) + dots(0, 'solid'), text: [{ x: 50, y: 152, t: 'solid', anchor: 'middle' }] },
      { name: 'liquid', label: 'liquid', closed: true, at: [165, 100], d: box(115) + dots(115, 'liquid'), text: [{ x: 165, y: 152, t: 'liquid', anchor: 'middle' }] },
      { name: 'gas', label: 'gas', closed: true, at: [280, 70], d: box(230) + dots(230, 'gas'), text: [{ x: 280, y: 152, t: 'gas', anchor: 'middle' }] },
    ],
  };
}

/* ---------- economics ---------- */

function supplyDemand(o: O): Diagram {
  const sh = String(o.shift ?? '');
  const dy = sh === 'demand_up' ? -30 : sh === 'demand_down' ? 30 : 0;
  const sy = sh === 'supply_up' ? -30 : sh === 'supply_down' ? 30 : 0; // supply_down: cheaper to make, curve drops
  const u = (150 + sy - dy) / 1.5, ex = 50 + u, ey = 190 + sy - 0.75 * u;
  return {
    w: 280, h: 250,
    parts: [
      { name: 'axes', label: 'axes', thin: true, d: 'M30 10 L30 224 L270 224 M24 18 L30 10 L36 18 M262 218 L270 224 L262 230', text: [{ x: 38, y: 12, t: 'price', size: 14 }, { x: 270, y: 244, t: 'quantity', size: 14, anchor: 'end' }] },
      { name: 'supply', label: 'supply (sellers)', at: [236, 40 + sy + 8], d: `M50 ${190 + sy} L250 ${40 + sy}`, text: [{ x: 252, y: 40 + sy, t: 'S', size: 20 }] },
      { name: 'demand', label: 'demand (buyers)', at: [236, 190 + dy - 8], d: `M50 ${40 + dy} L250 ${190 + dy}`, text: [{ x: 252, y: 196 + dy, t: 'D', size: 20 }] },
      { name: 'balance', label: 'the going price', dashed: true, at: [f(ex), f(ey)], d: `M30 ${f(ey)} L${f(ex)} ${f(ey)} M${f(ex)} ${f(ey)} L${f(ex)} 224 ` + circ(ex, ey, 5) },
    ],
  };
}

/* ---------- earth ---------- */

function waterCycle(): Diagram {
  let sea = 'M0 196';
  for (let i = 0; i < 6; i++) sea += ` Q${12 + i * 25} ${i % 2 ? 190 : 202} ${25 + i * 25} 196`;
  return {
    w: 300, h: 230,
    parts: [
      { name: 'sun', label: 'sun', at: [40, 34], d: circ(40, 30, 14) + ' M40 6 L40 0 M16 30 L10 30 M64 30 L70 30 M23 13 L19 9 M57 13 L61 9' },
      { name: 'sea', label: 'sea', thin: true, at: [60, 200], d: sea },
      { name: 'land', label: 'land', closed: true, at: [250, 160], d: 'M170 200 L220 120 L250 146 L300 126 L300 200Z' },
      { name: 'evaporation', label: 'water evaporates', accent: true, at: [64, 130], d: arrow([64, 184], [64, 80]) },
      { name: 'cloud', label: 'cloud (water vapour cools)', at: [140, 50], d: 'M104 70 C84 70 84 44 106 44 C108 24 142 22 148 40 C166 32 186 48 176 62 C186 70 180 74 170 70 Z' },
      { name: 'rain', label: 'rain', thin: true, at: [130, 100], d: 'M118 84 l-4 14 M134 84 l-4 14 M150 84 l-4 14 M126 104 l-4 14 M142 104 l-4 14' },
      { name: 'runoff', label: 'run-off back to the sea', accent: true, at: [190, 172], d: 'M232 160 Q200 186 130 190 ' + arrowHead([200, 188], [130, 190], 6) },
    ],
  };
}

function earthLayers(): Diagram {
  return {
    w: 260, h: 260,
    parts: [
      { name: 'crust', label: 'crust (thin skin)', closed: true, at: [214, 44], d: circ(130, 130, 120) },
      { name: 'mantle', label: 'mantle (hot, slow rock)', closed: true, at: [200, 80], d: circ(130, 130, 106) },
      { name: 'outer_core', label: 'outer core (liquid metal)', closed: true, at: [170, 110], d: circ(130, 130, 66) },
      { name: 'inner_core', label: 'inner core (solid metal)', closed: true, at: [140, 140], d: circ(130, 130, 32) },
    ],
  };
}

/* ---------- maths ---------- */

function fraction(o: O): Diagram {
  const d = Math.max(2, Math.min(12, Math.round(n(o.parts ?? o.d ?? o.denominator, 4))));
  const parts: Diagram['parts'] = [];
  for (let i = 0; i < d; i++) {
    const a0 = (i / d) * Math.PI * 2 - Math.PI / 2, a1 = ((i + 1) / d) * Math.PI * 2 - Math.PI / 2;
    const p = (a: number): Pt => [100 + 90 * Math.cos(a), 100 + 90 * Math.sin(a)];
    const [x0, y0] = p(a0), [x1, y1] = p(a1);
    parts.push({ name: `slice${i + 1}`, label: `slice ${i + 1}`, closed: true, d: `M100 100 L${f(x0)} ${f(y0)} A90 90 0 0 1 ${f(x1)} ${f(y1)} Z` });
  }
  return { w: 200, h: 200, parts };
}

function rightTriangle(o: O): Diagram {
  const t = (k: string, dflt: string) => (o[k] != null ? String(o[k]).slice(0, 8) : dflt);
  return {
    w: 240, h: 210,
    parts: [
      { name: 'triangle', label: 'right-angled triangle', closed: true, at: [60, 130], d: 'M30 180 L220 180 L30 40 Z', text: [{ x: 8, y: 116, t: t('a', 'a') }, { x: 120, y: 202, t: t('b', 'b'), anchor: 'middle' }, { x: 138, y: 100, t: t('c', 'c') }] },
      { name: 'right_angle', label: 'right angle (90 degrees)', thin: true, at: [40, 168], d: 'M30 160 L50 160 L50 180' },
    ],
  };
}

function numberLine(o: O): Diagram {
  const from = n(o.from, 0), to = n(o.to, 10);
  let step = n(o.step, 1);
  if (step <= 0 || (to - from) / step > 14) step = Math.max(1, Math.ceil((to - from) / 12));
  let d = 'M10 30 L310 30 M302 24 L310 30 L302 36', text: NonNullable<Diagram['parts'][0]['text']> = [];
  const span = to - from || 1;
  for (let v = from; v <= to + 1e-9; v += step) {
    const x = 20 + ((v - from) / span) * 270;
    d += ` M${f(x)} 24 L${f(x)} 36`;
    text.push({ x: f(x), y: 56, t: String(Math.round(v * 100) / 100), anchor: 'middle', size: 14 });
  }
  return { w: 320, h: 64, parts: [{ name: 'line', label: 'number line', at: [160, 30], d, text }] };
}


/* ---------- more everyday and science drawings ---------- */
const spikes = (cx: number, cy: number, r: number, n: number, l = 7) => { let d = ''; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; d += `M${f(cx + Math.cos(a) * r)} ${f(cy + Math.sin(a) * r)} L${f(cx + Math.cos(a) * (r + l))} ${f(cy + Math.sin(a) * (r + l))} `; } return d.trim(); };
const yShape = (x: number, y: number, s = 1) => `M${f(x)} ${f(y)} L${f(x)} ${f(y - 12 * s)} M${f(x)} ${f(y - 12 * s)} L${f(x - 7 * s)} ${f(y - 22 * s)} M${f(x)} ${f(y - 12 * s)} L${f(x + 7 * s)} ${f(y - 22 * s)}`;

function throat(): Diagram {
  return {
    w: 240, h: 350,
    parts: [
      { name: 'palate', label: 'roof of the mouth', at: [70, 52], d: 'M20 60 Q70 40 120 70' },
      { name: 'tongue', label: 'tongue', at: [70, 104], d: 'M20 92 Q70 114 126 96' },
      { name: 'soft_palate', label: 'soft palate', thin: true, at: [128, 80], d: 'M120 70 Q146 80 146 104' },
      { name: 'epiglottis', label: 'epiglottis', accent: true, at: [128, 104], d: 'M120 102 q16 -18 28 2' },
      { name: 'windpipe', label: 'windpipe', at: [122, 190], d: 'M122 112 L122 250 M142 112 L142 250' },
      { name: 'gullet', label: 'gullet', at: [168, 170], d: 'M146 106 L146 226 Q148 250 172 262 M168 106 L168 222 Q170 236 190 246' },
      { name: 'food', label: 'food ball', at: [157, 150], d: circ(157, 150, 9) },
      { name: 'push', label: 'squeeze', thin: true, d: arrow([200, 120], [200, 200]) },
      { name: 'stomach', label: 'stomach', closed: true, at: [190, 310], d: 'M172 262 C140 272 132 312 172 332 C212 348 252 322 242 292 C238 272 212 268 192 252' },
    ],
  };
}

function vibratingString(o: O): Diagram {
  const harmonic = Math.max(1, Math.min(4, Math.round(n(o.harmonic, 1))));
  const length = Math.max(0.35, Math.min(1, n(o.length, 1)));
  const x0 = 10 + 280 * (1 - length), W = 290 - x0, amp = 28 * (harmonic > 2 ? 0.7 : 1);
  let wave = '', back = '';
  for (let i = 0; i <= 48; i++) { const t = i / 48, x = x0 + W * t, dy = Math.sin(Math.PI * harmonic * t) * amp; wave += `${i ? 'L' : 'M'}${f(x)} ${f(70 - dy)} `; back += `${i ? 'L' : 'M'}${f(x)} ${f(70 + dy)} `; }
  return {
    w: 300, h: 150,
    parts: [
      { name: 'posts', label: 'fixed ends', at: [10, 40], d: 'M10 30 V110 M290 30 V110' },
      { name: 'rest', label: 'string at rest', dashed: true, d: `M${f(x0)} 70 H290` },
      { name: 'string', label: 'string', at: [x0 + W / (2 * harmonic), 70 - amp], d: wave.trim(), text: [{ x: 150, y: 140, t: length < 0.8 ? 'shorter string: faster shaking, higher note' : harmonic > 1 ? `${harmonic} loops: higher note` : 'long string: slow shaking, low note', anchor: 'middle', size: 16 }] },
      { name: 'string_back', label: 'swing', thin: true, d: back.trim() },
      ...(length < 1 ? [{ name: 'finger', label: 'finger', at: [x0, 70] as Pt, d: circ(x0, 70, 6) }] : []),
    ],
  };
}

function pot(o: O): Diagram {
  const sealed = o.sealed === true || String(o.state ?? '') === 'sealed' || o.kind === 'pressure';
  const flame = (x: number) => `M${x} 236 q-9 -10 0 -24 q3 8 8 8 q6 -8 -1 -16 q16 12 7 32Z`;
  const arrows = sealed
    ? arrow([80, 136], [80, 104]) + ' ' + arrow([130, 136], [130, 100]) + ' ' + arrow([180, 136], [180, 104])
    : arrow([80, 78], [80, 34]) + ' ' + arrow([130, 78], [130, 24]) + ' ' + arrow([180, 78], [180, 34]);
  const parts: Diagram['parts'] = [
    { name: 'pot', label: sealed ? 'cooker' : 'pot', at: [44, 150], d: 'M40 90 V190 Q40 206 56 206 H204 Q220 206 220 190 V90', text: [{ x: 130, y: 188, t: sealed ? '120 C' : '100 C', size: 22, anchor: 'middle' }] },
    { name: 'water', label: 'water', thin: true, at: [60, 152], d: 'M44 150 q14 -8 28 0 t28 0 t28 0 t28 0 t28 0 t28 0' },
    sealed
      ? { name: 'lid', label: 'lid', at: [214, 76], d: 'M30 90 H230 Q230 72 214 70 H46 Q30 72 30 90Z', closed: true }
      : { name: 'rim', label: 'no lid', thin: true, d: 'M30 90 H230' },
    { name: 'steam', label: sealed ? 'steam stays' : 'steam leaves', thin: true, at: [130, sealed ? 118 : 50], d: arrows },
    { name: 'heat', label: 'heat', at: [130, 226], d: flame(90) + ' ' + flame(130) + ' ' + flame(170) },
  ];
  if (sealed) parts.push({ name: 'valve', label: 'valve', at: [130, 50], d: 'M130 70 V56 M122 56 H138 ' + circ(130, 48, 6) });
  return { w: 260, h: 250, parts };
}

function sky(): Diagram {
  return {
    w: 300, h: 250,
    parts: [
      { name: 'sun', label: 'sun', at: [40, 34], d: circ(40, 34, 15) + ' ' + spikes(40, 34, 20, 8, 8) },
      { name: 'atmosphere', label: 'the air', dashed: true, at: [20, 104], d: 'M0 100 Q150 80 300 100 M0 200 Q150 180 300 200' },
      { name: 'sunlight', label: 'sunlight', at: [100, 90], d: arrow([62, 52], [146, 126]) },
      { name: 'air_molecule', label: 'air molecule', at: [150, 130], d: circ(150, 130, 5) },
      { name: 'red', label: 'red', thin: true, at: [210, 178], d: arrow([156, 136], [250, 216]) },
      { name: 'blue', label: 'blue', accent: true, at: [110, 190], d: arrow([146, 134], [98, 200]) + ' ' + arrow([152, 124], [222, 92]) + ' ' + arrow([156, 130], [214, 152]) + ' ' + arrow([146, 124], [118, 70]) },
      { name: 'eye', label: 'your eye', at: [272, 216], d: 'M248 218 q22 -22 44 0 q-22 22 -44 0Z ' + circ(270, 218, 5) },
      { name: 'seen', label: 'blue seen', dashed: true, thin: true, d: 'M222 92 L266 208 M214 152 L268 212' },
    ],
  };
}

function raindrop(): Diagram {
  return {
    w: 290, h: 250,
    parts: [
      { name: 'drop', label: 'raindrop', closed: true, at: [150, 70], d: circ(150, 120, 56) },
      { name: 'sunlight', label: 'sunlight', at: [50, 76], d: arrow([8, 64], [102, 90]) },
      { name: 'inside', label: 'path inside', thin: true, at: [196, 144], d: 'M104 88 L198 148 L108 158' },
      { name: 'colours', label: 'colours', accent: true, at: [60, 190], d: arrow([108, 158], [24, 186]) + ' ' + arrow([108, 158], [34, 208]) + ' ' + arrow([108, 158], [48, 228]), text: [{ x: 8, y: 180, t: 'red', size: 15 }, { x: 8, y: 244, t: 'violet', size: 15 }] },
    ],
  };
}

function vaccine(): Diagram {
  return {
    w: 300, h: 270,
    parts: [
      { name: 'weak_germ', label: 'weak germ', at: [50, 70], d: circ(50, 70, 16) + ' ' + spikes(50, 70, 16, 8, 6), dashed: true },
      { name: 'meet', label: 'meets', thin: true, d: arrow([82, 70], [124, 70]) },
      { name: 'white_cell', label: 'white blood cell', closed: true, at: [170, 38], d: circ(170, 70, 34) + ' ' + circ(170, 70, 12) },
      { name: 'make', label: 'learns', thin: true, d: arrow([208, 70], [244, 70]) },
      { name: 'antibodies', label: 'antibodies', at: [268, 56], d: yShape(266, 64) + ' ' + yShape(284, 88) + ' ' + yShape(262, 98) },
      { name: 'memory', label: 'remembers', thin: true, dashed: true, at: [170, 120], d: 'M170 108 Q170 130 170 134' },
      { name: 'real_germ', label: 'real germ', at: [90, 200], d: circ(90, 200, 20) + ' ' + spikes(90, 200, 20, 10, 7) },
      { name: 'attack', label: 'attack', accent: true, at: [150, 190], d: yShape(130, 190) + ' ' + yShape(150, 218, 1) + ' ' + yShape(124, 226, 1) + ' ' + yShape(140, 164, 1) },
    ],
  };
}


/** The arteries of the right arm, front view, as vessels along their real course (not circles): one line per artery. */
function armArteries(): Diagram {
  return {
    w: 260, h: 380,
    parts: [
      { name: 'heart', label: 'heart', closed: true, at: [20, 22], d: 'M8 14 C8 4 22 2 28 12 C34 2 48 4 48 14 C48 26 28 38 28 38 C28 38 8 26 8 14Z' },
      { name: 'aorta_arch', label: 'aortic arch', at: [60, 20], d: 'M30 12 C44 -2 78 0 92 18 L96 34' },
      { name: 'brachiocephalic', label: 'brachiocephalic trunk', at: [112, 24], d: 'M72 6 C84 6 100 10 112 24' },
      { name: 'subclavian', label: 'subclavian artery', accent: true, at: [150, 30], d: 'M112 24 C130 22 150 30 170 44' },
      { name: 'axillary', label: 'axillary artery', accent: true, at: [196, 62], d: 'M170 44 C184 52 196 66 204 84' },
      { name: 'brachial', label: 'brachial artery', accent: true, at: [212, 150], d: 'M204 84 C208 110 208 140 206 170 C205 190 204 204 202 214' },
      { name: 'profunda', label: 'deep brachial artery', thin: true, at: [190, 118], d: 'M206 96 C194 108 184 126 182 150' },
      { name: 'radial', label: 'radial artery', accent: true, at: [170, 290], d: 'M202 214 C196 240 184 270 172 316 C168 330 166 342 164 352' },
      { name: 'ulnar', label: 'ulnar artery', accent: true, at: [236, 290], d: 'M202 214 C214 236 226 268 232 304 C234 322 232 336 228 348' },
      { name: 'interosseous', label: 'interosseous artery', thin: true, at: [204, 270], d: 'M206 224 C204 250 202 276 200 300' },
      { name: 'palmar_arch', label: 'palmar arches (in the hand)', thin: true, at: [196, 366], d: 'M164 352 C176 370 214 374 228 348' },
      { name: 'bone_humerus', label: 'humerus (upper arm bone)', thin: true, at: [236, 130], d: 'M214 84 C220 120 220 160 218 204', dashed: true },
      { name: 'bone_forearm', label: 'radius and ulna (forearm bones)', thin: true, at: [250, 270], d: 'M214 222 C210 260 196 300 188 340 M222 222 C230 260 232 300 224 340', dashed: true },
    ],
  };
}

export const KITS: Record<string, (o: O) => Diagram> = {
  head: head, head_side: head, mouth: head,
  vessel: vessel, blood_vessel: vessel, artery: vessel,
  lungs: lungs, lung: lungs, breathing: lungs,
  digestive: digestive, digestive_system: digestive, stomach: digestive, gut: digestive,
  ear: ear, skin: skin, skin_layers: skin,
  plant: plant, photosynthesis: plant,
  states_of_matter: states, solid_liquid_gas: states,
  supply_demand: supplyDemand, market: supplyDemand,
  water_cycle: waterCycle, earth_layers: earthLayers, earth_interior: earthLayers,
  throat: throat, swallowing: throat, oesophagus: throat,
  vibrating_string: vibratingString, string: vibratingString, guitar_string: vibratingString,
  pot: pot, pressure_cooker: pot, cooking_pot: pot,
  sky: sky, sky_blue: sky, scattering: sky, raindrop: raindrop, rainbow: raindrop,
  vaccine: vaccine, immunity: vaccine,
  arm_arteries: armArteries, upper_limb_arteries: armArteries, arm: armArteries,
  fraction: fraction, pie: fraction, right_triangle: rightTriangle, pythagoras: rightTriangle, number_line: numberLine,
};
