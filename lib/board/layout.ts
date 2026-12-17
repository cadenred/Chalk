/* Keeps handwritten text on the board and off other things: wraps long text, shrinks it a little,
 * pulls it inside the edges and nudges it clear of icons, pictures and other text. Pure geometry. */
import type { BoardEl, TextEl } from '../types';
import { BOARD_H, BOARD_W } from '../types';

export interface Box { x: number; y: number; w: number; h: number }
const CHAR = 0.46; // Caveat is narrow: about this many em per character
const hit = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

const textWidthBase = (t: string, size: number, wide = false) => t.length * size * CHAR * (wide ? 1.22 : 1); // faint notes use the wider system font

export const textWidth = textWidthBase;

export function textBox(e: { x: number; y: number; text: string; size?: number; anchor?: string; style?: string }): Box {
  const size = e.size || 22, w = textWidth(e.text, size, e.style === 'faint');
  const x = e.anchor === 'middle' ? e.x - w / 2 : e.anchor === 'end' ? e.x - w : e.x;
  return { x, y: e.y - size * 0.85, w, h: size * 1.1 };
}

/** The footprint of something drawn from a spec (icon, picture): where text must not land. */
export function specBox(s: Record<string, unknown>): Box | null {
  const n = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
  if (s.shape === 'icon') {
    // the icon plus the label drawn under it, so text placed later stays clear of both
    const sz = n(s.size, 60), label = typeof s.label === 'string' ? s.label.slice(0, 40) : '';
    if (!label) return { x: n(s.x), y: n(s.y), w: sz, h: sz };
    const lw = Math.max(sz, textWidth(label, Math.max(14, Math.min(20, sz / 4))) + 6);
    return { x: n(s.x) + sz / 2 - lw / 2, y: n(s.y), w: lw, h: sz + 30 };
  }
  if (s.shape === 'image' || s.shape === 'map') return { x: n(s.x, 20), y: n(s.y, 40), w: n(s.w, 320), h: n(s.h, 240) };
  return null;
}

/** Thin boxes along a line, arrow or outline, so text placed later doesn't sit on top of it. */
export function lineBoxes(s: Record<string, unknown>): Box[] {
  const t = s.type ?? s.shape;
  const pt = (v: unknown): [number, number] | null => Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number' && isFinite(v[0]) && isFinite(v[1]) ? [v[0], v[1]] : null;
  let p: ([number, number] | null)[] = [];
  if (t === 'line' || t === 'polygon' || t === 'curve') p = Array.isArray(s.points) ? s.points.slice(0, 40).map(pt) : [];
  else if (t === 'arrow') p = [pt(s.from), pt(s.to)];
  else return [];
  if (t === 'polygon' || s.closed === true) p = [...p, p[0]];
  const out: Box[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i], b = p[i + 1];
    if (!a || !b) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.min(60, Math.ceil(len / 12)));
    for (let k = 0; k <= n; k++) { const x = a[0] + ((b[0] - a[0]) * k) / n, y = a[1] + ((b[1] - a[1]) * k) / n; out.push({ x: x - 6, y: y - 4, w: 12, h: 8 }); }
  }
  return out;
}

function wrap(text: string, size: number, maxW: number, wide = false): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (cur && textWidthBase(next, size, wide) > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [text];
}

/**
 * Lay out one text element. `placed` holds boxes already taken in this step (text, icons, pictures); the new text's
 * boxes are added to it. Returns the element, plus extra lines (ids "<id>__2"...) when it had to wrap.
 */
export function layoutText(e: TextEl, placed: Box[]): TextEl[] {
  const wide = e.style === 'faint';
  const textWidth = (t: string, sz: number) => textWidthBase(t, sz, wide);
  if (e.style === 'credit') return [e];
  if (e.style === 'checked') return [{ ...e, text: 'Checked', x: Math.max(40, Math.min(e.x, BOARD_W - 130)), size: 20, anchor: 'start' }];
  let size = e.size || 22;
  const anchor = e.anchor || 'start';
  const edge = 8;
  const avail = anchor === 'end' ? e.x - edge : anchor === 'middle' ? Math.min(e.x, BOARD_W - e.x) * 2 - 2 * edge : BOARD_W - e.x - edge;
  let lines = [e.text];
  const w0 = textWidth(e.text, size);
  if (w0 > avail) {
    // shrink a little first, then wrap
    const shrunk = Math.max(15, Math.min(size, (size * avail) / w0));
    if (textWidth(e.text, shrunk) <= avail) size = shrunk;
    else { size = Math.max(15, Math.min(size, 20)); lines = wrap(e.text, size, Math.max(60, avail), wide); }
  }
  let x = e.x;
  if (anchor === 'start') x = Math.max(edge, Math.min(x, BOARD_W - edge - Math.min(avail, textWidth(lines[0], size))));
  const lh = size * 1.15;
  const boxesAt = (y: number) => lines.map((t, i) => textBox({ x, y: y + i * lh, text: t, size, anchor, style: e.style }));
  let y = e.y;
  const free = (yy: number) => yy - size >= 14 && yy + (lines.length - 1) * lh <= BOARD_H - 6 && !boxesAt(yy).some((b) => placed.some((p) => hit(b, p)));
  if (!free(y)) {
    // try just below, then just above, whatever is in the way
    const blockers = boxesAt(y).flatMap((b) => placed.filter((p) => hit(b, p)));
    const cands: number[] = [];
    for (const p of blockers) { cands.push(p.y + p.h + size * 0.95); cands.push(p.y - 6 - (lines.length - 1) * lh); }
    for (let k = 1; k <= 6; k++) cands.push(y + k * lh, y - k * lh);
    const ok = cands.find(free);
    if (ok != null) y = ok;
  }
  boxesAt(y).forEach((b) => placed.push(b));
  return lines.map((t, i) => ({ ...e, id: i ? `${e.id}__${i + 1}` : e.id, text: t, x, y: Math.round((y + i * lh) * 10) / 10, size: Math.round(size * 10) / 10, ...(i ? { auto: [e.id], ref: e.ref } : {}) }));
}

export type { BoardEl };
