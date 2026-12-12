/* Turns the simple shapes the model writes into drawable board elements. */
import type { BoardEl, Pt } from '../types';
import { BOARD_H, BOARD_W } from '../types';
import { Hand, J, arrowHead, circ, r1 } from './hand';
import { compile } from './mathexpr';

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
      return [{ type: 'text', id, ref, x: num(s.x, 20), y: num(s.y, 40), text: String(s.text ?? ''), size: num(s.size, 22), style: s.style === 'faint' || s.style === 'accent' ? s.style : undefined, anchor: s.anchor === 'middle' || s.anchor === 'end' ? s.anchor : undefined }];
    case 'math':
      return [{ type: 'math', id, ref, x: num(s.x, 16), y: num(s.y, 40), w: num(s.w, BOARD_W - num(s.x, 16) - 8), h: num(s.h, 48), tex: String(s.tex ?? ''), size: num(s.size, 16) }];
    case 'dot':
      return [{ type: 'dot', id, ref, x: num(s.x), y: num(s.y) }];
    case 'line': {
      const p = pts(s.points);
      if (p.length < 2) return [];
      return [{ type: 'path', id, ref, d: hand.L(p), dashed, accent }];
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
      return [{ type: 'path', id, ref, d: hand.L([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]), dashed, accent, dur: 1.1 }];
    }
    case 'circle':
      return [{ type: 'path', id, ref, d: circ(num(s.cx), num(s.cy), num(s.r, 20)), dashed, accent }];
    case 'plot':
      return plot(s, id, ref, hand);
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
