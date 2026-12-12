/* The board: renders elements into an SVG and runs scene commands.
 * Every drawn group carries data-id and data-ref so taps and circles can be
 * mapped back to what was said about them. */
import { creditLine, imageSource } from '../credit';
import { allowedImage } from '../imagehosts';
import katex from 'katex';
import type { BoardEl, Cmd, ImageEl, TextEl } from '../types';
import { BOARD_H, BOARD_W } from '../types';
import { Hand } from './hand';

const NS = 'http://www.w3.org/2000/svg';
function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (parent) parent.appendChild(e);
  return e;
}
const raf2 = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));

export interface Box { x: number; y: number; width: number; height: number }

export class BoardEngine {
  readonly svg: SVGSVGElement;
  private main: SVGGElement;
  private aside: SVGGElement;
  readonly gest: SVGGElement;
  private ptr: SVGGElement;
  private defs = new Map<string, BoardEl>();
  private drawn = new Set<string>();
  private panelTop: number | null = null;
  private notes = 0;
  private hiddenFo: SVGForeignObjectElement[] = [];
  private view = { x: 0, y: 0, w: BOARD_W, h: BOARD_H };
  /** The resting view: grows when a step draws past the board's edges. */
  private home = { x: 0, y: 0, w: BOARD_W, h: BOARD_H };
  private camAnim = 0;
  reduceMotion = false;

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    svg.setAttribute('viewBox', `0 0 ${BOARD_W} ${BOARD_H}`);
    svg.innerHTML = '';
    this.main = el('g', { class: 'L-main' }, svg);
    this.aside = el('g', { class: 'L-aside' }, svg);
    this.gest = el('g', { class: 'L-gest' }, svg);
    this.ptr = el('g', { class: 'ptr' }, svg);
    el('path', { d: 'M0 0 L5 17 L8.5 11 L15 14.5 Z', fill: '#ffffff', stroke: '#0c0d0e', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }, this.ptr);
    this.reduceMotion = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /* ---------- element registry ---------- */
  define(e: BoardEl) { this.defs.set(e.id, e); }
  defineAll(list: BoardEl[]) { list.forEach((e) => this.define(e)); }
  has(id: string) { return this.defs.has(id); }
  isDrawn(id: string) { return this.drawn.has(id); }

  /* ---------- commands ---------- */
  run(c: Cmd, instant = false) {
    switch (c.op) {
      case 'scene.board.draw':
      case 'scene.image.show':
        if (c.id) this.drawTree(c.id, instant);
        break;
      case 'scene.board.erase':
        if (c.id) this.erase(c.id, instant);
        break;
      case 'scene.board.clear':
        this.clear(instant);
        break;
      case 'scene.board.dim':
        if (c.ref) this.dim(c.ref, true, instant);
        break;
      case 'scene.board.undim':
        if (c.ref) this.dim(c.ref, false, instant);
        break;
      case 'scene.board.highlight':
        if (!instant && c.ref) this.highlight(c.ref);
        break;
      case 'scene.board.note':
        if (!instant && c.text) this.note(c.text);
        break;
      case 'scene.board.math_note':
        if (!instant && c.tex) this.mathNote(c.tex);
        break;
      case 'scene.board.set_text':
        if (c.id && c.text != null) this.setText(c.id, c.text);
        break;
      case 'scene.image.label':
        if (c.ref && c.text) this.imageLabel(c.ref, c.text, instant);
        break;
      case 'scene.pointer.at':
        if (!instant && c.ref) this.pointAt(c.ref);
        break;
      case 'scene.pointer.move':
        if (!instant && c.x != null && c.y != null) this.movePtr(c.x, c.y);
        break;
      case 'scene.pointer.hide':
        this.hidePtr();
        break;
      case 'camera.focus':
        if (!instant && c.ref) this.focus(c.ref, c.zoom);
        break;
      case 'camera.reset':
        this.resetCamera(instant);
        break;
    }
  }

  /** Draw an element, or every element under an id prefix ("c1" draws "c1.R1", "c1.w3" ...). */
  drawTree(id: string, instant = false) {
    if (this.defs.has(id)) this.draw(id, instant);
    const pre = id + '.';
    const kids = [...this.defs.keys()].filter((k) => k.startsWith(pre) && !this.defs.get(k)!.auto);
    kids.forEach((k, i) => (instant || this.reduceMotion ? this.draw(k, true) : setTimeout(() => this.draw(k, false), i * 140)));
  }

  draw(id: string, instant = false) {
    const e = this.defs.get(id);
    if (!e) return;
    const old = this.main.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (old) old.remove();
    const g = el('g', { 'data-id': id, 'data-ref': e.ref || '' }, this.main);
    const inst = instant || this.reduceMotion;
    switch (e.type) {
      case 'path': {
        if (e.fill) {
          el('path', { d: e.d, class: 'ch fill' }, g);
          if (!inst) this.fadeIn(g);
        } else {
          el('path', { d: e.d, class: 'hit' }, g);
          const p = el('path', { d: e.d, class: 'ch' + (e.dashed ? ' dash' : '') + (e.accent ? ' y' : ''), pathLength: 1 }, g);
          if (e.dashed) { if (!inst) this.fadeIn(g); }
          else if (!inst) this.animStroke(p, e.dur || 0.9);
        }
        break;
      }
      case 'text': {
        const t = this.mkText(e, g);
        this.fitText(t, e);
        const b = t.getBBox();
        g.insertBefore(el('rect', { x: b.x - 6, y: b.y - 6, width: b.width + 12, height: b.height + 12, class: 'hitr' }), t);
        if (inst) { t.querySelectorAll('tspan').forEach((s) => ((s as SVGElement).style.transition = 'none')); t.classList.add('on'); }
        else raf2(() => t.classList.add('on'));
        break;
      }
      case 'math': {
        const fo = this.mkMath(e.x, e.y, e.w ?? BOARD_W - e.x - 8, e.h ?? 48, e.tex, g, e.size);
        const d = fo.firstChild as HTMLElement;
        if (inst) d.classList.add('inst', 'on');
        else raf2(() => d.classList.add('on'));
        break;
      }
      case 'dot': {
        el('circle', { cx: e.x, cy: e.y, r: 10, class: 'hitr' }, g);
        const c = el('circle', { cx: e.x, cy: e.y, r: 3.6, class: 'dot' }, g);
        if (inst) c.classList.add('on');
        else raf2(() => c.classList.add('on'));
        break;
      }
      case 'image':
        this.mkImage(e, g, inst);
        break;
    }
    this.drawn.add(id);
    this.autoDraw(inst);
    this.fitHome(inst);
  }

  /** Long handwritten lines shrink to stay on the board. */
  private fitText(t: SVGTextElement, e: TextEl) {
    const b = t.getBBox();
    const anchor = e.anchor || 'start';
    const avail = anchor === 'end' ? e.x - 6 : anchor === 'middle' ? Math.min(e.x, BOARD_W - e.x) * 2 - 12 : BOARD_W - e.x - 6;
    if (b.width > avail && avail > 40) t.setAttribute('font-size', String(((e.size || 20) * Math.max(0.55, avail / b.width)).toFixed(1)));
  }

  /** If anything sits past the board's edges, widen the resting view to include it. */
  private fitHome(instant: boolean) {
    let b: DOMRect;
    try { b = this.main.getBBox(); } catch { return; }
    if (!b.width && !b.height) return;
    const pad = 8;
    const x1 = Math.min(0, b.x - pad), y1 = Math.min(0, b.y - pad);
    const x2 = Math.max(BOARD_W, b.x + b.width + pad), y2 = Math.max(BOARD_H, b.y + b.height + pad);
    const h = this.home;
    if (x1 >= h.x - 1 && y1 >= h.y - 1 && x2 <= h.x + h.w + 1 && y2 <= h.y + h.h + 1) return;
    const atHome = Math.abs(this.view.w - h.w) < 1 && Math.abs(this.view.x - h.x) < 1 && Math.abs(this.view.y - h.y) < 1;
    this.home = { x: Math.min(h.x, x1), y: Math.min(h.y, y1), w: Math.max(h.x + h.w, x2) - Math.min(h.x, x1), h: Math.max(h.y + h.h, y2) - Math.min(h.y, y1) };
    if (atHome) { if (instant) { cancelAnimationFrame(this.camAnim); this.setView(this.home); } else this.animateView(this.home); }
  }

  private autoDraw(instant: boolean) {
    for (const [id, e] of this.defs) {
      if (!e.auto || this.drawn.has(id)) continue;
      if (e.auto.every((d) => this.drawn.has(d))) this.draw(id, instant);
    }
  }

  erase(id: string, instant = false) {
    const nodes = [...this.main.querySelectorAll<SVGGElement>('[data-id]')].filter((g) => {
      const d = g.getAttribute('data-id')!;
      return d === id || d.startsWith(id + '.');
    });
    nodes.forEach((g) => {
      this.drawn.delete(g.getAttribute('data-id')!);
      if (instant) g.remove();
      else { g.style.opacity = '0'; setTimeout(() => g.remove(), 450); }
    });
  }

  clear(instant = false) {
    this.hidePtr();
    this.closePanel(true);
    this.home = { x: 0, y: 0, w: BOARD_W, h: BOARD_H };
    this.resetCamera(true);
    this.drawn.clear();
    [...this.main.children].forEach((g) => {
      if (instant) g.remove();
      else { (g as SVGGElement).style.opacity = '0'; setTimeout(() => g.remove(), 450); }
    });
  }

  dim(ref: string, on: boolean, instant = false) {
    this.main.querySelectorAll<SVGGElement>(`[data-ref="${CSS.escape(ref)}"]`).forEach((g) => {
      if (instant) g.style.transition = 'none';
      g.style.opacity = on ? '0.16' : '';
    });
  }

  setText(id: string, text: string) {
    const e = this.defs.get(id);
    if (e && e.type === 'text') { e.text = text; if (this.drawn.has(id)) this.draw(id, true); return; }
    const t = this.svg.querySelector(`[data-text-id="${CSS.escape(id)}"]`);
    if (t) t.textContent = text;
  }

  /* ---------- geometry ---------- */
  refBox(ref: string): Box | null {
    let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9, any = false;
    this.main.querySelectorAll<SVGGElement>(`[data-ref="${CSS.escape(ref)}"]`).forEach((g) => {
      if (g.style.opacity === '0') return;
      const b = g.getBBox();
      if (!b.width && !b.height) return;
      any = true;
      x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height);
    });
    if (!any) {
      // image regions are rects inside an image group
      const r = this.main.querySelector<SVGRectElement>(`rect[data-region="${CSS.escape(ref)}"]`);
      if (r) { const b = r.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }
      // fall back to an element id
      const g = this.main.querySelector<SVGGElement>(`[data-id="${CSS.escape(ref)}"]`);
      if (g) { const b = g.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }
      return null;
    }
    return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
  }

  toBoard(clientX: number, clientY: number) {
    const pt = this.svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    const m = this.svg.getScreenCTM();
    return m ? pt.matrixTransform(m.inverse()) : pt;
  }

  /** Ref under a tap, or null. */
  hitRef(clientX: number, clientY: number, known?: (ref: string) => boolean): string | null {
    for (const n of document.elementsFromPoint(clientX, clientY)) {
      const r = (n as Element).getAttribute?.('data-region');
      if (r && (!known || known(r))) return r;
      const g = (n as Element).closest?.('[data-ref]');
      const ref = g?.getAttribute('data-ref');
      if (ref && (!known || known(ref))) return ref;
    }
    return null;
  }

  /** Best-covered ref inside a lasso (board coordinates). */
  lassoRef(pts: { x: number; y: number }[], known?: (ref: string) => boolean): string | null {
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const L = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
    const refs = new Set<string>();
    this.main.querySelectorAll('[data-ref]').forEach((n) => { const r = n.getAttribute('data-ref'); if (r && (n as SVGGElement).style.opacity !== '0') refs.add(r); });
    this.main.querySelectorAll('[data-region]').forEach((n) => refs.add(n.getAttribute('data-region')!));
    let best = 0, ref: string | null = null;
    for (const r of refs) {
      if (known && !known(r)) continue;
      const b = this.refBox(r);
      if (!b) continue;
      const ix = Math.max(0, Math.min(L.x2, b.x + b.width) - Math.max(L.x1, b.x));
      const iy = Math.max(0, Math.min(L.y2, b.y + b.height) - Math.max(L.y1, b.y));
      const cover = (ix * iy) / Math.max(1, b.width * b.height) - ((b.width * b.height) / (BOARD_W * BOARD_H)) * 0.5;
      if (cover > best) { best = cover; ref = r; }
    }
    return best >= 0.25 ? ref : null;
  }

  /** What's on the board, for question context. */
  summary(labels: Record<string, string>) {
    const out: { id: string; ref?: string; kind: string; text?: string; label?: string }[] = [];
    this.main.querySelectorAll<SVGGElement>(':scope > [data-id]').forEach((g) => {
      if (g.style.opacity === '0') return;
      const id = g.getAttribute('data-id')!;
      const e = this.defs.get(id);
      if (!e) return;
      const ref = e.ref || undefined;
      out.push({ id, ref, kind: e.type, text: e.type === 'text' ? e.text : e.type === 'math' ? e.tex : undefined, label: ref ? labels[ref] : undefined });
      if (e.type === 'image') e.regions.forEach((r) => out.push({ id: r.id, ref: r.id, kind: 'image-region', label: r.label }));
    });
    return out;
  }

  /* ---------- pointer, ring, camera ---------- */
  movePtr(x: number, y: number) {
    this.ptr.style.transform = `translate(${x}px,${y}px)`;
    this.ptr.classList.add('on');
  }
  pointAt(ref: string) {
    const b = this.refBox(ref);
    // tip just under the thing, so the arrow never covers its label
    if (b) this.movePtr(Math.max(4, Math.min(this.home.x + this.home.w - 18, b.x + b.width / 2)), Math.min(this.home.y + this.home.h - 20, b.y + b.height + 3));
  }
  hidePtr() { this.ptr.classList.remove('on'); }

  highlight(ref: string) {
    const b = this.refBox(ref);
    if (!b) return;
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, rx = b.width / 2 + 12, ry = b.height / 2 + 10;
    const p = el('path', { d: `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`, class: 'ch y', pathLength: 1 }, this.aside);
    this.animStroke(p, 0.7);
  }

  focus(ref: string, zoom = 1.6) {
    const b = this.refBox(ref);
    if (!b) return;
    const z = Math.max(1, Math.min(3, zoom));
    const H = this.home;
    const w = H.w / z, h = H.h / z;
    const x = Math.max(H.x, Math.min(H.x + H.w - w, b.x + b.width / 2 - w / 2));
    const y = Math.max(H.y, Math.min(H.y + H.h - h, b.y + b.height / 2 - h / 2));
    this.animateView({ x, y, w, h });
  }
  resetCamera(instant = false) {
    const home = { ...this.home };
    if (instant) { cancelAnimationFrame(this.camAnim); this.setView(home); } else this.animateView(home);
  }
  private setView(v: typeof this.view) {
    this.view = v;
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
  }
  private animateView(to: typeof this.view) {
    cancelAnimationFrame(this.camAnim);
    if (this.reduceMotion) return this.setView(to);
    const from = { ...this.view };
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / 700);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.setView({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, w: from.w + (to.w - from.w) * e, h: from.h + (to.h - from.h) * e });
      if (k < 1) this.camAnim = requestAnimationFrame(step);
    };
    this.camAnim = requestAnimationFrame(step);
  }

  /* ---------- aside panel: questions, Simpler and taps write here, in grey, on the same board ---------- */
  openPanel(top: number) {
    this.closePanel(true);
    this.notes = 0;
    this.panelTop = top;
    const g = el('g', { class: 'panel' }, this.aside);
    const h = top < 100 ? 134 : BOARD_H - top;
    this.main.querySelectorAll<SVGForeignObjectElement>('foreignObject').forEach((fo) => {
      const y = +fo.getAttribute('y')!, fh = +fo.getAttribute('height')!;
      if (y < top + h && y + fh > top) { fo.style.transition = 'opacity .25s'; fo.style.opacity = '0.07'; this.hiddenFo.push(fo); }
    });
    el('rect', { x: 0, y: top, width: BOARD_W, height: h, class: 'panelbg' }, g);
    const ly = top < 100 ? top + h : top;
    el('line', { x1: 12, x2: BOARD_W - 12, y1: ly, y2: ly, class: 'panelln' }, g);
  }
  /** Choose a panel position that doesn't cover the thing being talked about. */
  panelFor(ref?: string, preferred = 288) {
    const b = ref ? this.refBox(ref) : null;
    if (b && b.y + b.height / 2 > preferred - 10) return 6;
    return preferred;
  }
  private nextNoteY(h: number) {
    if (this.panelTop === null) this.openPanel(288);
    const y = this.panelTop! + 8 + this.notes * 28;
    this.notes += h;
    return y;
  }
  note(text: string) {
    const y = this.nextNoteY(1);
    const t = this.mkText({ type: 'text', id: '', x: 20, y: y + 18, text, size: 19 }, this.aside);
    t.classList.add('y');
    raf2(() => t.classList.add('on'));
  }
  mathNote(tex: string) {
    const y = this.nextNoteY(1.8);
    const fo = this.mkMath(14, y - 2, BOARD_W - 20, 46, tex, this.aside);
    (fo.firstChild as HTMLElement).classList.add('y');
    raf2(() => (fo.firstChild as HTMLElement).classList.add('on'));
  }
  closePanel(instant = false) {
    this.panelTop = null;
    this.notes = 0;
    this.hiddenFo.forEach((fo) => (fo.style.opacity = ''));
    this.hiddenFo = [];
    if (instant) { this.aside.innerHTML = ''; return; }
    [...this.aside.children].forEach((c) => {
      (c as SVGElement).style.transition = 'opacity .35s';
      (c as SVGElement).style.opacity = '0';
      setTimeout(() => c.remove(), 360);
    });
  }

  /* ---------- image labels ---------- */
  imageLabel(ref: string, text: string, instant: boolean) {
    const b = this.refBox(ref);
    if (!b) return;
    const img = [...this.defs.values()].find((e): e is ImageEl => e.type === 'image' && e.regions.some((r) => r.id === ref));
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
    const leftSide = img ? cx < img.x + img.w / 2 : cx < BOARD_W / 2;
    const tx = leftSide ? 8 : BOARD_W - 8;
    const ex = leftSide ? Math.max(b.x - 4, 60) : Math.min(b.x + b.width + 4, BOARD_W - 60);
    const id = `lbl:${ref}`;
    const hand = new Hand(id);
    this.define({ type: 'path', id: `${id}.l`, ref, d: hand.L([[leftSide ? 64 : BOARD_W - 64, cy], [ex, cy]]), accent: true, dur: 0.5 });
    this.define({ type: 'text', id: `${id}.t`, ref, x: tx, y: cy + 6, text, size: 18, anchor: leftSide ? 'start' : 'end' });
    this.draw(`${id}.l`, instant);
    this.draw(`${id}.t`, instant);
  }

  /* ---------- primitives ---------- */
  private fadeIn(g: SVGElement) {
    g.style.opacity = '0';
    raf2(() => (g.style.opacity = '1'));
  }
  private animStroke(p: SVGPathElement, dur: number) {
    p.style.strokeDasharray = '1 1';
    p.style.strokeDashoffset = '1';
    p.getBoundingClientRect();
    p.style.transition = `stroke-dashoffset ${dur}s ease-in-out`;
    p.style.strokeDashoffset = '0';
  }
  /** Handwritten text. "V_th" style: '_' starts a subscript that runs to the next space. */
  private mkText(e: TextEl, parent: Element) {
    const size = e.size || 20;
    const t = el('text', { x: e.x, y: e.y, class: 'hw' + (e.style ? ' ' + (e.style === 'accent' ? 'y' : e.style) : ''), 'font-size': size }, parent);
    if (e.anchor) t.setAttribute('text-anchor', e.anchor);
    if (e.id) t.setAttribute('data-text-id', e.id);
    let sub = false, first = true, i = 0;
    for (const ch of e.text) {
      if (ch === '_') { sub = true; first = true; continue; }
      if (sub && ch === ' ') {
        sub = false;
        const ts = el('tspan', { dy: -5 }, t);
        ts.textContent = ' ';
        ts.style.transitionDelay = i++ * 40 + 'ms';
        continue;
      }
      const a: Record<string, number> = {};
      if (sub) { a['font-size'] = size * 0.68; if (first) { a.dy = 5; first = false; } }
      const ts = el('tspan', a, t);
      ts.textContent = ch;
      ts.style.transitionDelay = i++ * 40 + 'ms';
    }
    return t;
  }
  private mkMath(x: number, y: number, w: number, h: number, tex: string, parent: Element, size = 16) {
    w = Math.max(60, Math.min(w, BOARD_W - x - 6));
    const fo = el('foreignObject', { x, y, width: w, height: Math.max(h, 400) }, parent);
    const d = document.createElement('div');
    d.className = 'mth';
    d.style.fontSize = size + 'px';
    d.style.transformOrigin = '0 0';
    d.style.width = 'max-content'; // so the reveal clip covers the whole equation, not just the box
    fo.appendChild(d);
    const render = (t: string) => { try { katex.render(t, d, { throwOnError: false, displayMode: false }); } catch { d.textContent = t; } };
    // Fit: shrink to the width; if that gets too small to read, break the line at each top-level "=".
    // KaTeX fonts can arrive after the first render and widen it, so fit again once they load.
    const fit = () => {
      render(tex);
      let nat = d.scrollWidth;
      if (nat > w) {
        const lines = splitAtEquals(tex);
        if (w / nat < 0.7 && lines.length > 1) {
          const rows = [lines[0] + '&' + lines[1], ...lines.slice(2).map((l) => '&' + l)];
          render(`\\begin{aligned}${rows.join('\\\\')}\\end{aligned}`);
          nat = d.scrollWidth;
        }
      }
      const s = nat > w ? Math.max(0.5, w / nat) : 1;
      d.style.transform = s < 1 ? `scale(${s.toFixed(3)})` : '';
      // room for underbrace labels and anything else below the baseline
      const need = Math.ceil(d.scrollHeight * s) + 6;
      fo.setAttribute('height', String(Math.max(h, need)));
    };
    fit();
    if (typeof document !== 'undefined' && document.fonts && document.fonts.status !== 'loaded') {
      document.fonts.ready.then(() => { if (fo.isConnected) { fit(); this.fitHome(true); } });
    }
    return fo;
  }
  private images = new Map<string, ImageEl>();
  /** The image whose source button is under this screen point, if any. */
  sourceAt(clientX: number, clientY: number): ImageEl | null {
    for (const n of document.elementsFromPoint(clientX, clientY)) {
      const b = (n as Element).closest?.('.srcbtn');
      if (b) return this.images.get(b.getAttribute('data-src') || '') ?? null;
    }
    return null;
  }
  private mkImage(e: ImageEl, g: SVGGElement, instant: boolean) {
    el('rect', { x: e.x, y: e.y, width: e.w, height: e.h, class: 'hitr' }, g);
    // only draw images from the allowed hosts (see lib/imagehosts.ts)
    const im = el('image', { x: e.x, y: e.y, width: e.w, height: e.h, preserveAspectRatio: 'xMidYMid meet', href: allowedImage(e.url) ? e.url : '' }, g);
    im.setAttribute('crossorigin', 'anonymous');
    for (const r of e.regions) {
      const rr = el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'hitr region', 'data-region': r.id }, g);
      rr.setAttribute('aria-label', r.label);
    }
    if (e.credit || e.sourceUrl || e.source) {
      // plain, untappable credit line under the image
      const line = creditLine(imageSource(e));
      const c = el('text', { x: e.x + e.w, y: Math.min(BOARD_H - 4, e.y + e.h + 12), class: 'credit', 'text-anchor': 'end' }, g);
      c.textContent = line.length > 70 ? line.slice(0, 68) + '…' : line;
      // small "i" in the image's top-right corner with its own tap zone: opens the source sheet
      const bx = e.x + e.w - 15, by = e.y + 15;
      const b = el('g', { class: 'srcbtn', 'data-src': e.id, role: 'button', 'aria-label': 'Image source' }, g);
      el('rect', { x: bx - 17, y: by - 17, width: 34, height: 34, class: 'srchit' }, b);
      el('circle', { cx: bx, cy: by, r: 10 }, b);
      const t = el('text', { x: bx, y: by + 4.5, 'text-anchor': 'middle' }, b);
      t.textContent = 'i';
      this.images.set(e.id, e);
    }
    if (!instant) this.fadeIn(g);
  }
}

/** Split TeX at top-level "=" (not inside braces), keeping "=" at the start of each later line. */
function splitAtEquals(tex: string): string[] {
  const out: string[] = [];
  let depth = 0, last = 0;
  for (let i = 0; i < tex.length; i++) {
    const c = tex[i];
    if (c === '\\') { i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    else if (c === '=' && depth === 0 && i > 0) { out.push(tex.slice(last, i)); last = i; }
  }
  out.push(tex.slice(last));
  return out.map((p) => p.trim()).filter(Boolean);
}
