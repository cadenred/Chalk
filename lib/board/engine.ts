/* The board: renders elements into an SVG and runs scene commands.
 * Every drawn group carries data-id and data-ref so taps and circles can be
 * mapped back to what was said about them. */
import { creditLine, imageSource } from '../credit';
import { allowedImage } from '../imagehosts';
import katex from 'katex';
import { looksLikeTex, repairTex, texToPlain } from '../tex';
import type { BoardEl, Cmd, ImageEl, TextEl } from '../types';
import { BOARD_H, BOARD_W } from '../types';
import { Hand } from './hand';

/* Board-only styles for newer features, kept with the engine that uses them.
 * Strokes and labels keep their on-screen size when the camera zooms (--zs = view width / resting width). */
const BOARD_CSS = `
svg.chalkb .ch{stroke-width:calc(2.3px*var(--zs,1))}
svg.chalkb .ch.y{stroke-width:calc(1.7px*var(--zs,1))}
svg.chalkb .ch.ring{stroke:var(--accent,#C99A2E);stroke-width:calc(2.2px*var(--zs,1))}
svg.chalkb .ch.thin{stroke-width:calc(1.3px*var(--zs,1))}
svg.chalkb .ch.dash{stroke-width:calc(1.6px*var(--zs,1));stroke-dasharray:calc(5px*var(--zs,1)) calc(6px*var(--zs,1))}
svg.chalkb .ch.fill{stroke-width:calc(1px*var(--zs,1))}
svg.chalkb .hatch path{fill:none;stroke:var(--chalk);stroke-width:calc(1.2px*var(--zs,1));stroke-linecap:round;opacity:.55}
svg.chalkb .spot{fill:var(--board);opacity:0;transition:opacity .45s ease;pointer-events:none}
svg.chalkb .spot.on{opacity:.8}
svg.chalkb .mover path{fill:var(--chalk);stroke:var(--board);stroke-width:calc(1px*var(--zs,1));stroke-linejoin:round}
svg.chalkb .dotring{fill:none;stroke:var(--chalk);stroke-width:calc(1.4px*var(--zs,1));opacity:0;transition:opacity .3s}
svg.chalkb .dotring.on{opacity:1}
svg.chalkb .imgframe{fill:none;stroke:var(--chalk);stroke-width:calc(1.6px*var(--zs,1));opacity:.75}
svg.chalkb image.reveal{transition:opacity .6s ease, clip-path .9s ease}
svg.chalkb .badge{fill:var(--accent,#C99A2E)}
svg.chalkb .badgetick{fill:none;stroke:#1F2A24;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
svg.chalkb text.hw.checked{fill:#1F2A24;font-style:normal;font-weight:700}
svg.chalkb text.credit{font:calc(8px*var(--zs,1)) system-ui,sans-serif}
`;

/* Small chalk glyphs that ride a route as it draws, pointing along it (drawn facing right, centred on 0,0). */
const MOVERS: Record<string, string> = {
  plane: 'M9 0 L5 -1.3 L-1 -8 L-3 -8 L0 -1.5 L-6 -1.5 L-8 -4 L-9.5 -4 L-8.5 0 L-9.5 4 L-8 4 L-6 1.5 L0 1.5 L-3 8 L-1 8 L5 1.3 Z',
  ship: 'M-9 1 L9 1 L6 5 L-6 5 Z M0 1 L0 -9 L6 -2 Z',
  car: 'M-8 3 L-8 -1 L-4 -2 L-2 -5 L4 -5 L7 -1 L8 3 Z M-5 4.5 a2 2 0 1 0 0.1 0 M5 4.5 a2 2 0 1 0 0.1 0',
  camel: 'M-9 -2 L-6 -6 L-4 -2 L-1 -7 L3 -2 L6 -3 L8 -7 L10 -6 L8 -1 L6 0 L6 7 L4 7 L4 1 L-4 1 L-4 7 L-6 7 L-6 1 Z',
  walk: 'M0 -9 a2.5 2.5 0 1 0 0.1 0 M-1 -5 L2 -5 L3 1 L5 7 L3 7 L1 2 L-2 7 L-4 7 L-1 1 Z',
  dot: 'M4 0 a4 4 0 1 0 -8 0 a4 4 0 1 0 8 0',
};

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
  /** Spotlight overlay sits between the lesson and the aside panel. */
  private fx: SVGGElement;
  private svgDefs: SVGDefsElement;
  private clipN = 0;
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
    svg.classList.add('chalkb');
    svg.style.setProperty('--zs', '1');
    const st = el('style', {}, svg);
    st.textContent = BOARD_CSS;
    this.svgDefs = el('defs', {}, svg);
    this.main = el('g', { class: 'L-main' }, svg);
    this.fx = el('g', { class: 'L-fx' }, svg);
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
      case 'scene.board.morph':
        if (c.id && c.to) this.morph(c.id, c.to, instant);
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
      case 'scene.board.shade':
        if (c.ref || c.id) this.shade(c.ref || c.id!, true, instant);
        break;
      case 'scene.board.unshade':
        if (c.ref || c.id) this.shade(c.ref || c.id!, false, instant);
        break;
      case 'scene.board.spotlight':
        if (c.ref || c.id) this.spotlight(c.ref || c.id!, instant);
        break;
      case 'scene.board.spotlight_off':
        this.spotlightOff(instant);
        break;
      case 'scene.pointer.trace':
        if (!instant && (c.ref || c.id)) this.trace(c.ref || c.id!);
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
        if (c.ref || c.id) this.focus(c.ref || c.id!, c.zoom, instant);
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
    const kids = [...this.defs.keys()].filter((k) => k.startsWith(pre) && !this.defs.get(k)!.auto && !this.drawn.has(k));
    // many parts (a world map, a big circuit) arrive quickly so detail never slows the lesson down
    const gap = Math.min(140, 900 / Math.max(1, kids.length));
    kids.forEach((k, i) => (instant || this.reduceMotion ? this.draw(k, true) : setTimeout(() => this.draw(k, false), i * gap)));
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
          const cls = 'ch' + (e.dashed ? ' dash' : '') + (e.accent ? ' y' : '') + (e.thin ? ' thin' : '');
          // pathLength would stretch the dash pattern over the whole line, so dashed lines go without it
          const p = el('path', e.dashed ? { d: e.d, class: cls } : { d: e.d, class: cls, pathLength: 1 }, g);
          if (e.mover) this.ride(p, g, e.mover, inst ? 0 : e.dur || 2, !!e.dashed);
          else if (e.dashed) { if (!inst) this.fadeIn(g); }
          else if (!inst) this.animStroke(p, e.dur || 0.9);
        }
        break;
      }
      case 'text': {
        const t = this.mkText(e, g);
        // written while zoomed in: keep it the same size on screen
        const zs = this.view.w / this.home.w;
        if (!e.k && zs < 0.98 && e.style !== 'credit') t.setAttribute('font-size', String(((e.size || 20) * zs).toFixed(2)));
        this.fitText(t, e);
        const b = t.getBBox();
        g.insertBefore(el('rect', { x: b.x - 6, y: b.y - 6, width: b.width + 12, height: b.height + 12, class: 'hitr' }), t);
        if (e.style === 'checked') {
          // the gold "Checked" badge: a pill with a tick, shown once the answer has been verified
          const pill = el('rect', { x: b.x - 26, y: b.y - 1, width: b.width + 36, height: b.height + 2, rx: (b.height + 2) / 2, class: 'badge' });
          const cy = b.y + b.height / 2;
          const tick = el('path', { d: `M${b.x - 17} ${cy} l4 4 l8 -8`, class: 'badgetick' });
          g.insertBefore(tick, t); g.insertBefore(pill, tick);
        }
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
        const zs = e.k ?? Math.min(1, this.view.w / this.home.w);
        el('circle', { cx: e.x, cy: e.y, r: 10 * zs, class: 'hitr' }, g);
        const c = el('circle', { cx: e.x, cy: e.y, r: (e.big ? 2.8 : 3.6) * zs, class: 'dot' }, g);
        const ring = e.big ? el('circle', { cx: e.x, cy: e.y, r: 6 * zs, class: 'dotring' }, g) : null;
        if (inst) { c.classList.add('on'); ring?.classList.add('on'); }
        else raf2(() => { c.classList.add('on'); ring?.classList.add('on'); });
        break;
      }
      case 'image':
        this.mkImage(e, g, inst);
        break;
    }
    this.drawn.add(id);
    this.autoDraw(inst);
    this.fitHome(inst);
    if (!inst) this.follow(g);
  }

  /* When something is drawn outside what the camera shows (zoomed in, or past the edge), move to it:
   * pan if it fits at this zoom; if it's bigger, show the whole thing for a moment, then go back to working zoom. */
  private offView: { x: number; y: number; width: number; height: number } | null = null;
  private followT = 0;
  private follow(g: SVGGElement) {
    let r: DOMRect;
    try { r = g.getBBox(); } catch { return; }
    if (!r.width && !r.height) return;
    const v = this.view, m = 2;
    if (r.x >= v.x - m && r.y >= v.y - m && r.x + r.width <= v.x + v.w + m && r.y + r.height <= v.y + v.h + m) return;
    const o = this.offView;
    this.offView = o ? { x: Math.min(o.x, r.x), y: Math.min(o.y, r.y), width: Math.max(o.x + o.width, r.x + r.width) - Math.min(o.x, r.x), height: Math.max(o.y + o.height, r.y + r.height) - Math.min(o.y, r.y) } : { x: r.x, y: r.y, width: r.width, height: r.height };
    clearTimeout(this.followT);
    // wait a beat: a map or a circuit draws many parts in a row
    this.followT = window.setTimeout(() => this.followNow(), 220);
  }
  private followNow() {
    const b = this.offView;
    this.offView = null;
    if (!b) return;
    const H = this.home, v = this.view, pad = 14 * (v.w / H.w);
    const atHome = Math.abs(v.w - H.w) < 1 && Math.abs(v.h - H.h) < 1;
    if (atHome) return; // fitHome already widened the resting view
    const clampX = (x: number, w: number) => Math.max(H.x, Math.min(H.x + H.w - w, x));
    const clampY = (y: number, h: number) => Math.max(H.y, Math.min(H.y + H.h - h, y));
    if (b.width + pad * 2 <= v.w && b.height + pad * 2 <= v.h) {
      // fits at this zoom: slide just enough to bring it in
      const x = b.x - pad < v.x ? b.x - pad : b.x + b.width + pad > v.x + v.w ? b.x + b.width + pad - v.w : v.x;
      const y = b.y - pad < v.y ? b.y - pad : b.y + b.height + pad > v.y + v.h ? b.y + b.height + pad - v.h : v.y;
      this.animateView({ x: clampX(x, v.w), y: clampY(y, v.h), w: v.w, h: v.h }, 600);
      return;
    }
    // too big for this zoom: show everything, then settle back to working zoom around the new drawing
    const work = { w: v.w, h: v.h };
    this.animateView({ ...H }, 700);
    this.followT = window.setTimeout(() => {
      const x = clampX(b.x + b.width / 2 - work.w / 2, work.w), y = clampY(b.y + b.height / 2 - work.h / 2, work.h);
      this.animateView({ x, y, w: work.w, h: work.h }, 800);
    }, 2000);
  }

  /** Long handwritten lines shrink to stay on the board. */
  private fitText(t: SVGTextElement, e: TextEl) {
    if (e.style === 'credit') return;
    const b = t.getBBox();
    const anchor = e.anchor || 'start';
    const avail = anchor === 'end' ? e.x - 6 : anchor === 'middle' ? Math.min(e.x, BOARD_W - e.x) * 2 - 12 : BOARD_W - e.x - 6;
    if (b.width > avail && avail > 40) t.setAttribute('font-size', String(((e.size || 20) * Math.max(0.55, avail / b.width)).toFixed(1)));
  }

  /** If anything sits past the board's edges, widen the resting view to include it. */
  private fitHome(instant: boolean) {
    // union of what's really on the board: skip things fading out after a clear, and the hatching (it's clipped to its shape)
    let bx1 = 1e9, by1 = 1e9, bx2 = -1e9, by2 = -1e9;
    for (const n of this.main.children) {
      const g = n as SVGGElement;
      if (g.style.opacity === '0') continue;
      let r: DOMRect;
      try { r = g.getBBox(); } catch { continue; }
      if (!r.width && !r.height) continue;
      bx1 = Math.min(bx1, r.x); by1 = Math.min(by1, r.y); bx2 = Math.max(bx2, r.x + r.width); by2 = Math.max(by2, r.y + r.height);
    }
    if (bx2 < bx1) return;
    const b = { x: bx1, y: by1, width: bx2 - bx1, height: by2 - by1 };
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

  /** Ease drawing `from` into the same-shaped drawing `to` (same parts, different numbers), then leave `to` on the board. */
  morph(from: string, to: string, instant = false) {
    const nums = (d: string) => (d.match(/-?\d*\.?\d+/g) || []).map(Number);
    const skel = (d: string) => d.replace(/-?\d*\.?\d+/g, '#');
    const jobs: { g: SVGGElement; a: string; b: string }[] = [];
    if (!instant && !this.reduceMotion) {
      for (const key of this.drawn) {
        if (key !== from && !key.startsWith(from + '.')) continue;
        const a = this.defs.get(key), b = this.defs.get(to + key.slice(from.length));
        if (a?.type !== 'path' || b?.type !== 'path' || skel(a.d) !== skel(b.d)) continue;
        const g = this.main.querySelector<SVGGElement>(`[data-id="${CSS.escape(key)}"]`);
        if (g) jobs.push({ g, a: a.d, b: b.d });
      }
    }
    const finish = () => { this.erase(from, true); this.drawTree(to, true); };
    if (!jobs.length) { finish(); return; }
    const t0 = performance.now(), dur = 900;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / dur), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      for (const j of jobs) {
        const na = nums(j.a), nb = nums(j.b);
        let i = 0;
        const d = skel(j.a).replace(/#/g, () => String(Math.round((na[i] + (nb[i] - na[i]) * e) * 10) / 10) + (i++, ''));
        j.g.querySelectorAll('path').forEach((p) => p.setAttribute('d', d));
      }
      if (k < 1) requestAnimationFrame(step); else finish();
    };
    requestAnimationFrame(step);
  }

  clear(instant = false) {
    this.hidePtr();
    this.spotlightOff(true);
    this.closePanel(true);
    this.home = { x: 0, y: 0, w: BOARD_W, h: BOARD_H };
    clearTimeout(this.followT); this.offView = null;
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
      // fall back to an element id, or everything under an id prefix ("m.africa" is every African country)
      const g = this.main.querySelector<SVGGElement>(`[data-id="${CSS.escape(ref)}"]`);
      if (g) { const b = g.getBBox(); return { x: b.x, y: b.y, width: b.width, height: b.height }; }
      const pre = ref + '.';
      this.main.querySelectorAll<SVGGElement>(':scope > [data-id]').forEach((n) => {
        if (!n.getAttribute('data-id')!.startsWith(pre) || n.style.opacity === '0') return;
        const d = this.defs.get(n.getAttribute('data-id')!);
        if (d && d.type === 'path' && d.dashed) return; // neighbours drawn for context don't count
        const b = n.getBBox();
        if (!b.width && !b.height) return;
        any = true;
        x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.width); y2 = Math.max(y2, b.y + b.height);
      });
      return any ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } : null;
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
    const zs = this.view.w / this.home.w;
    this.ptr.style.transform = `translate(${x}px,${y}px) scale(${zs.toFixed(3)})`;
    this.ptr.classList.add('on');
  }
  pointAt(ref: string) {
    const b = this.refBox(ref);
    // tip just under the thing, so the arrow never covers its label
    if (!b) return;
    // big things (a country, a photo): point into the middle; small things: tip just under, so the arrow never covers a label
    const big = b.width > this.view.w * 0.25 && b.height > this.view.h * 0.12;
    const v = this.view;
    const x = Math.max(v.x + 4, Math.min(v.x + v.w - 18, b.x + b.width / 2));
    const y = big ? b.y + b.height / 2 : Math.min(v.y + v.h - 20, b.y + b.height + 3);
    this.movePtr(x, y);
  }
  hidePtr() { this.ptr.classList.remove('on'); }

  highlight(ref: string) {
    const b = this.refBox(ref);
    if (!b) return;
    const zs = this.view.w / this.home.w;
    // a ring only makes sense around something small and exact; around a big area it just scribbles over the drawing
    if (b.width * b.height > this.home.w * this.home.h * 0.3) { this.pointAt(ref); return; }
    // wide enough to clear the corners of the box, so it encloses the whole thing and nothing else
    const cx = b.x + b.width / 2, cy = b.y + b.height / 2, rx = (b.width / 2) * 1.2 + 10 * zs, ry = (b.height / 2) * 1.2 + 8 * zs;
    const p = el('path', { d: `M${cx - rx} ${cy} a${rx} ${ry} 0 1 0 ${2 * rx} 0 a${rx} ${ry} 0 1 0 ${-2 * rx} 0`, class: 'ch ring', pathLength: 1 }, this.aside);
    this.animStroke(p, 0.7);
  }

  /** Zoom to something. With no zoom given, frame it so it fills most of the board. */
  focus(ref: string, zoom?: number, instant = false) {
    const b = this.refBox(ref);
    if (!b) return;
    const H = this.home;
    const fit = Math.min(H.w / Math.max(8, b.width * 1.25), H.h / Math.max(8, b.height * 1.25));
    const z = Math.max(1, Math.min(8, typeof zoom === 'number' && zoom > 0 ? zoom : Math.min(5, fit)));
    const w = H.w / z, h = H.h / z;
    const x = Math.max(H.x, Math.min(H.x + H.w - w, b.x + b.width / 2 - w / 2));
    const y = Math.max(H.y, Math.min(H.y + H.h - h, b.y + b.height / 2 - h / 2));
    if (instant || this.reduceMotion) { cancelAnimationFrame(this.camAnim); this.setView({ x, y, w, h }); }
    else this.animateView({ x, y, w, h }, z > 2.5 ? 1100 : 700);
  }
  resetCamera(instant = false) {
    const home = { ...this.home };
    if (instant) { cancelAnimationFrame(this.camAnim); this.setView(home); } else this.animateView(home);
  }
  private setView(v: typeof this.view) {
    this.view = v;
    this.svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
    this.svg.style.setProperty('--zs', (v.w / this.home.w).toFixed(4));
  }
  private animateView(to: typeof this.view, ms = 700) {
    cancelAnimationFrame(this.camAnim);
    if (this.reduceMotion) return this.setView(to);
    const from = { ...this.view };
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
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
    if (!instant) this.spotlightOff();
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

  /* ---------- shading, spotlight, tracing, movers ---------- */
  /** Creide hatching inside every closed outline that belongs to a ref. */
  shade(ref: string, on: boolean, instant = false) {
    const groups = [...this.main.querySelectorAll<SVGGElement>(`[data-ref="${CSS.escape(ref)}"]`)];
    for (const g of groups) {
      g.querySelectorAll('.hatch').forEach((h) => h.remove());
      if (!on) continue;
      const e = this.defs.get(g.getAttribute('data-id') || '');
      if (!e || e.type !== 'path' || !e.closed) continue;
      const src = g.querySelector<SVGPathElement>('path.ch');
      if (!src) continue;
      const b = src.getBBox();
      const cid = `chalk-clip-${++this.clipN}`;
      const cp = el('clipPath', { id: cid }, this.svgDefs);
      el('path', { d: e.d }, cp);
      const hg = el('g', { class: 'hatch', 'clip-path': `url(#${cid})` }, g);
      const gap = Math.max(3.5, Math.min(7, Math.max(b.width, b.height) / 18)) * (this.view.w / this.home.w);
      const span = b.width + b.height;
      let d = '';
      // 45-degree strokes, cut to the shape's box (the clip path does the rest)
      for (let t = gap / 2; t < span; t += gap) {
        const ax = b.x + Math.min(t, b.width), ay = b.y + Math.max(0, t - b.width);
        const cx = b.x + Math.max(0, t - b.height), cy = b.y + Math.min(t, b.height);
        d += `M${ax.toFixed(1)} ${ay.toFixed(1)} L${cx.toFixed(1)} ${cy.toFixed(1)} `;
      }
      const p = el('path', { d, pathLength: 1 }, hg);
      if (!instant && !this.reduceMotion) this.animStroke(p, 0.7);
    }
  }

  spotlight(ref: string, instant = false) {
    const b = this.refBox(ref);
    if (!b) return;
    this.spotlightOff(true);
    const H = this.home, pad = 6;
    const x = b.x - pad, y = b.y - pad, w = b.width + pad * 2, h = b.height + pad * 2, r = Math.min(14, w / 4, h / 4);
    const outer = `M${H.x - 50} ${H.y - 50}h${H.w + 100}v${H.h + 100}h${-(H.w + 100)}z`;
    const hole = `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`;
    const p = el('path', { d: outer + hole, 'fill-rule': 'evenodd', class: 'spot' }, this.fx);
    if (instant || this.reduceMotion) p.classList.add('on');
    else raf2(() => p.classList.add('on'));
  }
  spotlightOff(instant = false) {
    [...this.fx.querySelectorAll('.spot')].forEach((n) => {
      if (instant) { n.remove(); return; }
      n.classList.remove('on');
      setTimeout(() => n.remove(), 460);
    });
  }

  /** The pointer runs around the outline of something (a country's border, a region of a photo). */
  trace(ref: string) {
    const groups = [...this.main.querySelectorAll<SVGGElement>(`[data-ref="${CSS.escape(ref)}"]`)];
    const path = groups.map((g) => g.querySelector<SVGPathElement>('path.ch')).find(Boolean);
    let at: (k: number) => { x: number; y: number };
    if (path) {
      const len = path.getTotalLength();
      at = (k) => path.getPointAtLength(k * len);
    } else {
      const b = this.refBox(ref);
      if (!b) return;
      const cx = b.x + b.width / 2, cy = b.y + b.height / 2, rx = b.width / 2 + 4, ry = b.height / 2 + 4;
      at = (k) => ({ x: cx + rx * Math.cos(k * 2 * Math.PI - Math.PI / 2), y: cy + ry * Math.sin(k * 2 * Math.PI - Math.PI / 2) });
    }
    if (this.reduceMotion) return this.pointAt(ref);
    const prev = this.ptr.style.transition;
    const t0 = performance.now(), ms = 1800;
    const p0 = at(0);
    this.movePtr(p0.x, p0.y);
    setTimeout(() => {
      this.ptr.style.transition = 'opacity .3s';
      const step = (t: number) => {
        const k = Math.min(1, (t - t0 - 650) / ms);
        const p = at(Math.max(0, k));
        this.movePtr(p.x, p.y);
        if (k < 1) requestAnimationFrame(step);
        else this.ptr.style.transition = prev;
      };
      requestAnimationFrame(step);
    }, 650);
  }

  /** Draw a route with a little plane (or ship, car...) riding its tip, turned to follow the line. */
  private ride(p: SVGPathElement, g: SVGGElement, kind: string, dur: number, dashed: boolean) {
    const zs = this.view.w / this.home.w;
    const m = el('g', { class: 'mover' }, g);
    el('path', { d: MOVERS[kind] || MOVERS.plane }, m);
    const len = p.getTotalLength();
    const place = (k: number) => {
      const a = p.getPointAtLength(k * len), b = p.getPointAtLength(Math.min(len, k * len + 1.5));
      const c = p.getPointAtLength(Math.max(0, k * len - 1.5));
      const ang = (Math.atan2(b.y - c.y, b.x - c.x) * 180) / Math.PI;
      const sc = kind === 'dot' ? 0.8 * zs : 1.05 * zs;
      const flip = (kind === 'ship' || kind === 'car' || kind === 'camel' || kind === 'walk') ? (Math.abs(ang) > 90 ? -1 : 1) : 1;
      const rot = flip < 0 ? ang - 180 : ang;
      m.setAttribute('transform', `translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${kind === 'plane' || kind === 'dot' ? ang.toFixed(1) : (kind === 'walk' ? 0 : rot.toFixed(1))}) scale(${(sc * flip).toFixed(3)} ${sc.toFixed(3)})`);
    };
    if (!dur) { place(1); return; }
    if (dashed) { p.style.opacity = '0'; }
    else { p.style.strokeDasharray = '1 1'; p.style.strokeDashoffset = '1'; }
    const t0 = performance.now();
    const step = (t: number) => {
      const k0 = Math.min(1, (t - t0) / (dur * 1000));
      const k = k0 < 0.5 ? 2 * k0 * k0 : 1 - Math.pow(-2 * k0 + 2, 2) / 2;
      if (dashed) p.style.opacity = String(Math.min(1, k * 3));
      else p.style.strokeDashoffset = String(1 - k);
      place(k);
      if (k0 < 1 && p.isConnected) requestAnimationFrame(step);
    };
    place(0);
    requestAnimationFrame(step);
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
    const t = el('text', { x: e.x, y: e.y, class: e.style === 'credit' ? 'credit' : 'hw' + (e.style ? ' ' + (e.style === 'accent' ? 'y' : e.style) : ''), 'font-size': size }, parent);
    if (e.anchor) t.setAttribute('text-anchor', e.anchor);
    if (e.id) t.setAttribute('data-text-id', e.id);
    let sub = false, first = true, i = 0;
    // raw TeX that slipped into a text line (older lessons): show it as readable maths, not markup
    const txt = looksLikeTex(e.text) ? texToPlain(e.text) : e.text;
    for (const ch of txt) {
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
    const render = (t: string) => { t = repairTex(t); try { katex.render(t, d, { throwOnError: false, displayMode: false }); } catch { d.textContent = t; } };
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
    const im = el('image', { x: e.x, y: e.y, width: e.w, height: e.h, preserveAspectRatio: 'xMidYMid meet', href: allowedImage(e.url) || /^\/demo\/[\w.-]+$/.test(e.url) ? e.url : '', class: 'reveal' }, g);
    im.setAttribute('crossorigin', 'anonymous');
    // a photo pinned to the board: a light hand-drawn frame that chalks itself on
    const hand = new Hand(e.id + 'f');
    const fx = e.x - 3, fy = e.y - 3, fw = e.w + 6, fh = e.h + 6;
    const frame = el('path', { d: hand.L([[fx, fy], [fx + fw, fy], [fx + fw, fy + fh], [fx, fy + fh], [fx, fy]], 0.8), class: 'imgframe', pathLength: 1 }, g);
    // if the picture can't load, say so quietly instead of leaving an empty frame
    // first failure: try once more after a moment, without the CORS request (some picture hosts refuse it
    // or throttle a burst of requests); only a second failure shows the note
    let retried = false;
    im.addEventListener('error', () => {
      if (!retried && im.isConnected) {
        retried = true;
        const src = im.getAttribute('href') || '';
        im.removeAttribute('crossorigin');
        setTimeout(() => { if (im.isConnected) im.setAttribute('href', src); }, 1200);
        return;
      }
      im.remove();
      const t = el('text', { x: e.x + e.w / 2, y: e.y + e.h / 2, class: 'credit', 'text-anchor': 'middle' }, g);
      t.textContent = "(the picture didn't load)";
    });
    if (!instant && !this.reduceMotion) {
      this.animStroke(frame, 0.7);
      // reveal top to bottom, like it's being unrolled onto the board
      im.style.clipPath = 'inset(0 0 100% 0)';
      im.style.opacity = '0';
      im.getBoundingClientRect();
      setTimeout(() => { im.style.clipPath = 'inset(0 0 0 0)'; im.style.opacity = '1'; }, 250);
    }
    for (const r of e.regions) {
      const rr = el('rect', { x: r.x, y: r.y, width: r.w, height: r.h, class: 'hitr region', 'data-region': r.id }, g);
      rr.setAttribute('aria-label', r.label);
    }
    if (e.credit || e.sourceUrl || e.source) {
      // no credit text on the board (Dylan, 2026-12-14): the credit lives in the source sheet behind the "i"
      // small "i" in the image's top-right corner with its own tap zone: opens the source sheet
      const bx = e.x + e.w - 15, by = e.y + 15;
      const b = el('g', { class: 'srcbtn', 'data-src': e.id, role: 'button', 'aria-label': 'Image source' }, g);
      el('rect', { x: bx - 17, y: by - 17, width: 34, height: 34, class: 'srchit' }, b);
      el('circle', { cx: bx, cy: by, r: 10 }, b);
      const t = el('text', { x: bx, y: by + 4.5, 'text-anchor': 'middle' }, b);
      t.textContent = 'i';
      this.images.set(e.id, e);
    }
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
