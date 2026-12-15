/* A still picture of a lesson's board for its library card: the richest drawing in the lesson,
 * as a standalone SVG in the chalk style. Pure string work, so it runs on the server. */
import { texToPlain } from '../tex';
import type { BoardEl, Step } from '../types';
import { BOARD_H, BOARD_W } from '../types';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** How much drawing an element adds (text counts little: a card of words isn't a picture). */
function weight(e: BoardEl): number {
  if (e.type === 'path') return 1 + Math.min(6, e.d.length / 300);
  if (e.type === 'dot') return 0.5;
  if (e.type === 'math') return 0.4;
  if (e.type === 'text') return e.style === 'credit' ? 0 : 0.15;
  return 0; // pictures from the web aren't drawn into the snapshot
}

/** The board as it stands at the end of each step (since the last clear), and the one with the most drawing. */
export function richestBoard(steps: Step[]): BoardEl[] | null {
  let cur: BoardEl[] = [];
  let best: BoardEl[] | null = null;
  let bestScore = 0;
  for (const s of steps) {
    if (s.clear) cur = [];
    cur = [...cur, ...(s.elements || [])];
    const paths = cur.filter((e) => e.type === 'path').length;
    const score = cur.reduce((t, e) => t + weight(e), 0);
    if (paths >= 3 && score > bestScore) { bestScore = score; best = cur; }
  }
  return best;
}

/** Rough box around what's drawn, from absolute path points and text positions. */
function bounds(els: BoardEl[]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < -50 || y < -50 || x > BOARD_W + 50 || y > BOARD_H + 50) return;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  };
  for (const e of els) {
    if (e.type === 'path') {
      // only absolute commands (capital letters) give positions without replaying the path
      const re = /([MLQCTS])([^A-Za-z]*)/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(e.d))) {
        const n = m[2].trim().split(/[\s,]+/).map(Number);
        for (let i = 0; i + 1 < n.length; i += 2) add(n[i], n[i + 1]);
      }
    } else if (e.type === 'dot') add(e.x, e.y);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: BOARD_W, h: BOARD_H };
  const pad = 24;
  return { x: x0 - pad, y: y0 - pad, w: Math.max(80, x1 - x0 + pad * 2), h: Math.max(80, y1 - y0 + pad * 2) };
}

/** The SVG for a library card. theme: the board's colours in dark or light mode. */
export interface SnapLabel { x: number; y: number; size: number; fill: string; anchor?: string; text: string }
/** With `labels`, words and formulas are not written into the SVG but handed back here, so the caller can draw them in its own font
 *  (an SVG used as a picture inside the share image is drawn without the handwriting font, and its words come out as boxes). */
export function boardSvg(els: BoardEl[], theme: 'dark' | 'light' = 'dark', labels?: SnapLabel[]): string {
  const chalk = theme === 'dark' ? '#efefef' : '#1c1c1e';
  const accent = theme === 'dark' ? '#f2d16b' : '#a6731a';
  const dim = theme === 'dark' ? '#9b9ca0' : '#5d5e62';
  const board = theme === 'dark' ? '#141517' : '#fcfcfa';
  // the drawing sets the frame; only labels that sit on the drawing come along (no formulas or notes around it)
  const b = bounds(els);
  els = els.filter((e) => e.type !== 'math' && !(e.type === 'text' && (e.style === 'faint' || e.style === 'credit' || e.x < b.x || e.x > b.x + b.w || e.y < b.y || e.y > b.y + b.h + 4)));
  // card pictures are roughly square to 4:3: widen the box so the drawing sits in the middle
  const ratio = 4 / 3;
  let { x, y, w, h } = b;
  if (w / h < ratio) { const nw = h * ratio; x -= (nw - w) / 2; w = nw; } else { const nh = w / ratio; y -= (nh - h) / 2; h = nh; }
  const sw = Math.max(1.6, (w / BOARD_W) * 2.4).toFixed(2);
  const out: string[] = [];
  for (const e of els) {
    if (e.type === 'path') {
      const cls = e.fill ? `fill="${e.accent ? accent : chalk}" stroke="none"` : `fill="none" stroke="${e.accent ? accent : chalk}" stroke-width="${e.thin ? (+sw * 0.6).toFixed(2) : sw}"${e.dashed ? ` stroke-dasharray="${(+sw * 2.5).toFixed(1)} ${(+sw * 3).toFixed(1)}"` : ''}`;
      out.push(`<path d="${esc(e.d)}" ${cls}/>`);
    } else if (e.type === 'dot') {
      out.push(`<circle cx="${e.x}" cy="${e.y}" r="${e.big ? 3.5 : 2.5}" fill="${chalk}"/>`);
    } else if (e.type === 'text' && e.style !== 'credit') {
      const fill = e.style === 'faint' ? dim : e.style === 'accent' ? accent : chalk;
      if (labels) labels.push({ x: e.x, y: e.y, size: (e.size || 20) * (e.k || 1), fill, anchor: e.anchor, text: e.text });
      else out.push(`<text x="${e.x}" y="${e.y}" font-size="${(e.size || 20) * (e.k || 1)}" fill="${fill}"${e.anchor ? ` text-anchor="${e.anchor}"` : ''}>${esc(e.text)}</text>`);
    } else if (e.type === 'math') {
      if (labels) labels.push({ x: e.x, y: e.y, size: e.size || 20, fill: chalk, text: texToPlain(e.tex) });
      else out.push(`<text x="${e.x}" y="${e.y}" font-size="${e.size || 20}" fill="${chalk}">${esc(texToPlain(e.tex))}</text>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}" preserveAspectRatio="xMidYMid meet">`
    + `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" fill="${board}"/>`
    + `<g stroke-linecap="round" stroke-linejoin="round" font-family="Caveat, 'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive">${out.join('')}</g></svg>`;
}
