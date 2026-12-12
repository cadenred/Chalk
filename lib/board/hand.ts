/* Hand-drawn geometry. Seeded so the same element always looks the same. */
import type { Pt } from '../types';

export class Hand {
  private s: number;
  constructor(seed: string | number = 11) {
    let h = typeof seed === 'number' ? seed : 0;
    if (typeof seed === 'string') for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
    this.s = (Math.abs(h) % 2147483646) + 1;
  }
  rnd() {
    this.s = (this.s * 16807) % 2147483647;
    return this.s / 2147483647;
  }
  jt(a: number) {
    return (this.rnd() - 0.5) * 2 * a;
  }
  /** Wobbly polyline through points. */
  L(pts: Pt[], wob = 1): string {
    const r = r1;
    let d = `M${r(pts[0][0] + this.jt(0.5 * wob))} ${r(pts[0][1] + this.jt(0.5 * wob))}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x, y] = pts[i];
      d += ` Q${r((x0 + x) / 2 + this.jt(wob))} ${r((y0 + y) / 2 + this.jt(wob))} ${r(x + this.jt(0.5 * wob))} ${r(y + this.jt(0.5 * wob))}`;
    }
    return d;
  }
  resH(x1: number, x2: number, y: number, n = 6, amp = 7) {
    const s = (x2 - x1) / n;
    const p: Pt[] = [[x1, y]];
    for (let i = 0; i < n; i++) p.push([x1 + s * (i + 0.5), y + (i % 2 ? amp : -amp)]);
    p.push([x2, y]);
    return this.L(p, 0.6);
  }
  resV(x: number, y1: number, y2: number, n = 6, amp = 7) {
    const s = (y2 - y1) / n;
    const p: Pt[] = [[x, y1]];
    for (let i = 0; i < n; i++) p.push([x + (i % 2 ? amp : -amp), y1 + s * (i + 0.5)]);
    p.push([x, y2]);
    return this.L(p, 0.6);
  }
  /** Smooth curve through points (Catmull-Rom to cubic Bézier). */
  curve(pts: Pt[]): string {
    if (pts.length < 3) return this.L(pts);
    let d = `M${r1(pts[0][0])} ${r1(pts[0][1])}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C${r1(c1[0])} ${r1(c1[1])} ${r1(c2[0])} ${r1(c2[1])} ${r1(p2[0])} ${r1(p2[1])}`;
    }
    return d;
  }
}

export const r1 = (n: number) => Math.round(n * 10) / 10;

export function circ(cx: number, cy: number, r: number) {
  return `M${r1(cx - r)} ${r1(cy)} a${r1(r)} ${r1(r)} 0 1 0 ${r1(2 * r)} 0 a${r1(r)} ${r1(r)} 0 1 0 ${r1(-2 * r)} 0`;
}
/** Voltage source: circle with + and − marks (+ on top). */
export function vsrc(cx: number, cy: number, r: number) {
  return (
    circ(cx, cy, r) +
    ` M${r1(cx - 4)} ${r1(cy - r * 0.45)} h8 M${r1(cx)} ${r1(cy - r * 0.45 - 4)} v8 M${r1(cx - 4)} ${r1(cy + r * 0.45)} h8`
  );
}
export function arrowHead(from: Pt, to: Pt, size = 7) {
  const a = Math.atan2(to[1] - from[1], to[0] - from[0]);
  const l: Pt = [to[0] - size * Math.cos(a - 0.45), to[1] - size * Math.sin(a - 0.45)];
  const r: Pt = [to[0] - size * Math.cos(a + 0.45), to[1] - size * Math.sin(a + 0.45)];
  return `M${r1(l[0])} ${r1(l[1])} L${r1(to[0])} ${r1(to[1])} L${r1(r[0])} ${r1(r[1])}`;
}
export const J = (...a: string[]) => a.join(' ');
