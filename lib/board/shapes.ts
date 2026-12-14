/* Turns the simple shapes the model writes into drawable board elements. */
import { looksLikeTex, repairTex } from '../tex';
import type { BoardEl, Pt } from '../types';
import { BOARD_H, BOARD_W } from '../types';
import { Hand, J, arrowHead, circ, r1 } from './hand';
import { compile } from './mathexpr';
import { findIcon } from './icons';
import { diagramElements } from './diagrams';

export interface ShapeSpec {
  type: string;
  id: string;
  ref?: string;
  [k: string]: unknown;
}

const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const clampX = (x: number) => Math.max(0, Math.min(BOARD_W, x));
const clampY = (y: number) => Math.max(0, Math.min(BOARD_H, y));
const pts = (v: unknown): Pt[] =>
  Array.isArray(v) ? v.filter((p) => Array.isArray(p) && p.length >= 2).map((p) => [clampX(num(p[0])), clampY(num(p[1]))] as Pt) : [];

/** Returns null for shapes that need the server (circuit, image). */
export function shapeToElements(s: ShapeSpec): BoardEl[] | null {
  const id = String(s.id);
  const ref = s.ref ? String(s.ref) : undefined;
  const hand = new Hand(id);
  const dashed = !!s.dashed;
  const accent = s.style === 'accent';
  switch (s.type) {
    case 'text':
      // maths that arrived as plain text becomes a real formula
      if (looksLikeTex(String(s.text ?? ''))) {
        const sz = num(s.size, 22), x = num(s.x, 20);
        return [{ type: 'math', id, ref, x, y: num(s.y, 40) - sz, w: BOARD_W - x - 8, h: Math.round(sz * 2.2), tex: repairTex(String(s.text).replace(/^\$+|\$+$/g, '')), size: Math.round(sz * 0.75) }];
      }
      return [{ type: 'text', id, ref, x: num(s.x, 20), y: num(s.y, 40), text: String(s.text ?? ''), size: num(s.size, 22), style: s.style === 'faint' || s.style === 'accent' ? s.style : undefined, anchor: s.anchor === 'middle' || s.anchor === 'end' ? s.anchor : undefined }];
    case 'math':
      return [{ type: 'math', id, ref, x: num(s.x, 16), y: num(s.y, 40), w: num(s.w, BOARD_W - num(s.x, 16) - 8), h: num(s.h, 48), tex: repairTex(String(s.tex ?? '')), size: num(s.size, 16) }];
    case 'dot':
      return [{ type: 'dot', id, ref, x: num(s.x), y: num(s.y) }];
    case 'line':
    case 'polygon': {
      const p = pts(s.points);
      if (p.length < 2) return [];
      const closed = s.type === 'polygon' || s.closed === true;
      return [{ type: 'path', id, ref, d: hand.L(closed ? [...p, p[0]] : p) + (closed ? 'Z' : ''), dashed, accent, ...(closed ? { closed: true } : {}) }];
    }
    case 'curve': {
      const p = pts(s.points);
      if (p.length < 2) return [];
      return [{ type: 'path', id, ref, d: hand.curve(p), dashed, accent, dur: 1.1 }];
    }
    case 'arrow': {
      const [a, b] = [pts([s.from])[0], pts([s.to])[0]];
      if (!a || !b) return [];
      return [{ type: 'path', id, ref, d: J(hand.L([a, b]), arrowHead(a, b)), accent }];
    }
    case 'rect': {
      const x = num(s.x), y = num(s.y), w = num(s.w, 40), h = num(s.h, 40);
      return [{ type: 'path', id, ref, d: hand.L([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]), dashed, accent, dur: 1.1, closed: true }];
    }
    case 'circle':
    case 'ellipse': {
      const cx = num(s.cx), cy = num(s.cy), rx = num(s.rx, num(s.r, 20)), ry = num(s.ry, num(s.r, rx));
      return [{ type: 'path', id, ref, d: `M${r1(cx - rx)} ${r1(cy)} a${r1(rx)} ${r1(ry)} 0 1 0 ${r1(2 * rx)} 0 a${r1(rx)} ${r1(ry)} 0 1 0 ${r1(-2 * rx)} 0`, dashed, accent, closed: true }];
    }
    case 'plot':
      return plot(s, id, ref, hand);
    case 'icon':
      return icon(s, id, ref);
    case 'sketch':
      return sketch(s, id, ref);
    case 'timeline':
      return timeline(s, id, ref, hand);
    case 'bars':
      return bars(s, id, ref, hand);
    case 'diagram':
      return diagramElements(s, id, ref) ?? [{ type: 'text', id, ref: ref ?? id, x: num(s.x, 20) + 10, y: num(s.y, 60) + 30, text: String(s.name ?? ''), size: 20 }];
    case 'label':
    case 'callout':
      return callout(s, id, ref, hand);
    default:
      return null;
  }
}

function plot(s: ShapeSpec, id: string, ref: string | undefined, hand: Hand): BoardEl[] {
  const x = num(s.x, 30), y = num(s.y, 60), w = num(s.w, 300), h = num(s.h, 200);
  const xmin = num(s.xmin, -5), xmax = num(s.xmax, 5);
  const out: BoardEl[] = [];
  let f: ((x: number) => number) | null = null;
  try { f = compile(String(s.fn ?? '')); } catch { f = null; }
  const samples: Pt[] = [];
  if (f) for (let i = 0; i <= 120; i++) {
    const xv = xmin + ((xmax - xmin) * i) / 120;
    const yv = f(xv);
    if (isFinite(yv)) samples.push([xv, yv]);
  }
  let ymin = typeof s.ymin === 'number' ? s.ymin : Math.min(...samples.map((p) => p[1]), 0);
  let ymax = typeof s.ymax === 'number' ? s.ymax : Math.max(...samples.map((p) => p[1]), 0);
  if (ymax - ymin < 1e-9) { ymax += 1; ymin -= 1; }
  const X = (v: number) => x + ((v - xmin) / (xmax - xmin)) * w;
  const Y = (v: number) => y + h - ((v - ymin) / (ymax - ymin)) * h;
  const ax0 = Math.min(Math.max(0, xmin), xmax), ay0 = Math.min(Math.max(0, ymin), ymax);
  const axes = J(hand.L([[x, Y(ay0)], [x + w, Y(ay0)]]), arrowHead([x, Y(ay0)], [x + w + 2, Y(ay0)]), hand.L([[X(ax0), y + h], [X(ax0), y]]), arrowHead([X(ax0), y + h], [X(ax0), y - 2]));
  out.push({ type: 'path', id: `${id}.axes`, ref: `${id}.axes`, d: axes, dur: 0.8 });
  if (s.xlabel) out.push({ type: 'text', id: `${id}.xl`, ref: `${id}.axes`, x: x + w - 4, y: Y(ay0) + 22, text: String(s.xlabel), size: 18, anchor: 'end' });
  if (s.ylabel) out.push({ type: 'text', id: `${id}.yl`, ref: `${id}.axes`, x: X(ax0) + 8, y: y + 6, text: String(s.ylabel), size: 18 });
  // break the curve where it leaves the frame
  const segs: Pt[][] = [];
  let cur: Pt[] = [];
  for (const [xv, yv] of samples) {
    if (yv < ymin - (ymax - ymin) * 0.05 || yv > ymax + (ymax - ymin) * 0.05) { if (cur.length > 1) segs.push(cur); cur = []; continue; }
    cur.push([r1(X(xv)), r1(Y(yv))]);
  }
  if (cur.length > 1) segs.push(cur);
  const d = segs.map((sg) => hand.curve(sg.filter((_, i) => i % 3 === 0 || i === sg.length - 1))).join(' ');
  out.push({ type: 'path', id, ref: ref ?? id, d: d || 'M0 0', dur: 1.6, accent: s.style === 'accent' });
  return out;
}

/* ---------- icons: a named chalk drawing, scaled into place ---------- */
function icon(s: ShapeSpec, id: string, ref: string | undefined): BoardEl[] {
  const ic = findIcon(s.name ?? s.icon);
  const size = Math.max(16, Math.min(220, num(s.size, 70)));
  const x = num(s.x, 20), y = num(s.y, 60);
  const label = typeof s.label === 'string' ? s.label.slice(0, 40) : '';
  if (!ic) {
    // unknown icon: a quiet handwritten word, so the step still reads
    return [{ type: 'text', id, ref: ref ?? id, x: x + size / 2, y: y + size / 2 + 6, text: label || String(s.name ?? ''), size: 18, anchor: 'middle' }];
  }
  const k = size / 100;
  const out: BoardEl[] = [];
  const d = ic.d.map((p) => scalePath(p, x, y, k, k)).filter(Boolean).join(' ');
  out.push({ type: 'path', id, ref: ref ?? id, d, dur: 0.8, accent: s.style === 'accent' });
  if (ic.fill?.length) out.push({ type: 'path', id: `${id}.f`, ref: ref ?? id, d: ic.fill.map((p) => scalePath(p, x, y, k, k)).join(' '), fill: true, auto: [id] });
  if (label) out.push({ type: 'text', id: `${id}.t`, ref: ref ?? id, x: r1(x + size / 2), y: r1(y + size + 18), text: label, size: Math.max(14, Math.min(20, size / 4)), anchor: 'middle', ...({ auto: [id] }) });
  return out;
}

/* ---------- sketch: freehand path data in a 100x100 box, placed and scaled ---------- */
function sketch(s: ShapeSpec, id: string, ref: string | undefined): BoardEl[] {
  const list = (Array.isArray(s.paths) ? s.paths : typeof s.d === 'string' ? [s.d] : []).filter((p): p is string => typeof p === 'string').slice(0, 24);
  const x = num(s.x, 20), y = num(s.y, 60), w = num(s.w, 120), h = num(s.h, w);
  const d = list.map((p) => scalePath(p, x, y, w / 100, h / 100)).filter(Boolean).join(' ');
  if (!d) return [];
  return [{ type: 'path', id, ref: ref ?? id, d, dur: Math.min(2, 0.6 + list.length * 0.15), dashed: !!s.dashed, accent: s.style === 'accent' }];
}

/** Parse SVG path data (any commands) and map it into board space. Anything that isn't path data is dropped. */
export function scalePath(d: string, ox: number, oy: number, sx: number, sy: number): string {
  if (!/^[\sMmLlHhVvCcSsQqTtAaZz0-9.,eE+-]*$/.test(d) || d.length > 4000) return '';
  const toks = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g) || [];
  let out = '', cmd = '', i = 0;
  const n = () => parseFloat(toks[i++] ?? '0');
  const X = (v: number, rel: boolean) => r1(rel ? v * sx : ox + v * sx);
  const Y = (v: number, rel: boolean) => r1(rel ? v * sy : oy + v * sy);
  const argc: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  let guard = 0;
  while (i < toks.length && guard++ < 5000) {
    if (/[A-Za-z]/.test(toks[i])) { cmd = toks[i++]; out += cmd; if (cmd === 'z' || cmd === 'Z') continue; }
    else if (!cmd) return '';
    else out += ' ';
    const lc = cmd.toLowerCase(), rel = cmd !== cmd.toUpperCase();
    if (lc === 'z') { i++; continue; }
    const need = argc[lc];
    if (toks.slice(i, i + need).some((t) => /[A-Za-z]/.test(t)) || i + need > toks.length) break;
    const a: number[] = [];
    if (lc === 'h') a.push(X(n(), rel));
    else if (lc === 'v') a.push(Y(n(), rel));
    else if (lc === 'a') { const rx = n(), ry = n(), rot = n(), la = n(), sw = n(), ex = n(), ey = n(); a.push(r1(rx * sx), r1(ry * sy), rot, la ? 1 : 0, sw ? 1 : 0, X(ex, rel), Y(ey, rel)); }
    else for (let k = 0; k < need; k += 2) { a.push(X(n(), rel), Y(n(), rel)); }
    out += a.join(' ');
    if (lc === 'm') cmd = rel ? 'l' : 'L';
  }
  return out.trim();
}

/* ---------- timeline: an axis with dated events, each its own element ---------- */
function timeline(s: ShapeSpec, id: string, ref: string | undefined, hand: Hand): BoardEl[] {
  const events = (Array.isArray(s.events) ? s.events : []).slice(0, 10).map((e) => e as Record<string, unknown>).filter((e) => typeof e.year === 'number' || typeof e.at === 'number');
  if (!events.length) return [];
  const x = num(s.x, 24), y = num(s.y, 200), w = num(s.w, BOARD_W - 48);
  const vals = events.map((e) => num(e.year ?? e.at, 0));
  const lo = num(s.from, Math.min(...vals)), hi = num(s.to, Math.max(...vals));
  const span = hi - lo || 1;
  const X = (v: number) => x + ((v - lo) / span) * w;
  const out: BoardEl[] = [{ type: 'path', id: `${id}.axis`, ref: ref ?? id, d: J(hand.L([[x - 6, y], [x + w + 8, y]]), arrowHead([x, y], [x + w + 10, y], 6)), dur: 0.8 }];
  const above: number[] = [], below: number[] = [];
  events.forEach((e, k) => {
    const v = vals[k];
    const ex = X(v);
    const eid = typeof e.id === 'string' && e.id ? `${id}.${e.id.replace(/[^\w-]/g, '_')}` : `${id}.e${k}`;
    const text = String(e.label ?? '').slice(0, 34);
    const yearTxt = typeof e.date === 'string' ? e.date.slice(0, 14) : String(e.year ?? e.at);
    // alternate above and below, nudged so labels don't collide
    const side = k % 2 === 0 ? -1 : 1;
    const lane = side < 0 ? above : below;
    const row = Math.min(2, lane.filter((px) => Math.abs(px - ex) < 70).length);
    lane.push(ex);
    const ly = y + side * (26 + row * 36);
    out.push({ type: 'path', id: eid, ref: eid, d: J(hand.L([[ex, y - 6], [ex, y + 6]]), hand.L([[ex, y + side * 8], [ex, ly - side * 16]], 0.4)), dur: 0.4 });
    out.push({ type: 'text', id: `${eid}.y`, ref: eid, x: r1(ex), y: r1(ly + (side < 0 ? -12 : 4)), text: yearTxt, size: 16, anchor: 'middle', auto: [eid] });
    if (text) out.push({ type: 'text', id: `${eid}.t`, ref: eid, x: r1(Math.max(x + 4, Math.min(x + w - 4, ex))), y: r1(ly + (side < 0 ? 6 : 22)), text, size: 15, anchor: ex < x + 40 ? 'start' : ex > x + w - 40 ? 'end' : 'middle', auto: [eid] });
  });
  return out;
}

/* ---------- bars: a small hand-drawn bar chart ---------- */
function bars(s: ShapeSpec, id: string, ref: string | undefined, hand: Hand): BoardEl[] {
  const items = (Array.isArray(s.items) ? s.items : []).slice(0, 8).map((e) => e as Record<string, unknown>).filter((e) => typeof e.value === 'number');
  if (!items.length) return [];
  const x = num(s.x, 30), y = num(s.y, 60), w = num(s.w, 300), h = num(s.h, 200);
  const max = Math.max(...items.map((e) => e.value as number), 1e-9);
  const bw = (w / items.length) * 0.6, gap = (w / items.length) * 0.4;
  const out: BoardEl[] = [{ type: 'path', id: `${id}.axis`, ref: ref ?? id, d: hand.L([[x, y], [x, y + h], [x + w, y + h]]), dur: 0.6 }];
  items.forEach((e, k) => {
    const v = e.value as number;
    const bh = Math.max(2, (v / max) * (h - 26));
    const bx = x + gap / 2 + k * (bw + gap), by = y + h - bh;
    const bid = typeof e.id === 'string' && e.id ? `${id}.${e.id.replace(/[^\w-]/g, '_')}` : `${id}.b${k}`;
    // a chalk bar: outline plus hatching
    let hatch = '';
    for (let t = 6; t < bw + bh; t += 7) {
      const a: Pt = [bx + Math.min(t, bw), by + Math.max(0, t - bw)];
      const b: Pt = [bx + Math.max(0, t - bh), by + Math.min(t, bh)];
      hatch += ` M${r1(a[0])} ${r1(a[1])} L${r1(b[0])} ${r1(b[1])}`;
    }
    out.push({ type: 'path', id: bid, ref: bid, d: hand.L([[bx, y + h], [bx, by], [bx + bw, by], [bx + bw, y + h]]) + hatch, dur: 0.7, closed: true });
    out.push({ type: 'text', id: `${bid}.v`, ref: bid, x: r1(bx + bw / 2), y: r1(by - 6), text: String(e.show ?? v), size: 15, anchor: 'middle', auto: [bid] });
    out.push({ type: 'text', id: `${bid}.t`, ref: bid, x: r1(bx + bw / 2), y: r1(y + h + 18), text: String(e.label ?? '').slice(0, 14), size: 15, anchor: 'middle', auto: [bid] });
  });
  return out;
}

/* ---------- callout: a label with a leader line to a point on a drawing ---------- */
function callout(s: ShapeSpec, id: string, ref: string | undefined, hand: Hand): BoardEl[] {
  const to = pts([s.to])[0], at = pts([s.at ?? s.from])[0];
  const text = String(s.text ?? '').slice(0, 40);
  if (!to || !at || !text) return [];
  const left = at[0] < to[0];
  const ex: Pt = [at[0] + (left ? 4 : -4), at[1] - 5];
  const dx = to[0] - ex[0], dy = to[1] - ex[1], L = Math.hypot(dx, dy) || 1;
  const tip: Pt = [to[0] - (dx / L) * 3, to[1] - (dy / L) * 3];
  return [
    { type: 'path', id, ref: ref ?? id, d: J(hand.L([ex, tip], 0.6), `M${r1(tip[0] + 2.5)} ${r1(tip[1])} a2.5 2.5 0 1 0 -5 0 a2.5 2.5 0 1 0 5 0`), dur: 0.5 },
    { type: 'text', id: `${id}.t`, ref: ref ?? id, x: at[0], y: at[1], text, size: num(s.size, 17), anchor: left ? 'end' : 'start', auto: [id] },
  ];
}
