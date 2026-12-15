import 'server-only';
/* Accurate maps for lessons. The model names what to show ("Africa", "Ghana",
 * places, lat/lon marks, routes); real outlines come from Natural Earth (public
 * domain) and geoBoundaries region data, so a map is never guessed freehand.
 *
 * Ids (so the model can address parts without seeing them first), for a map with id "m":
 *   m.<continent>.<country>   each country, e.g. m.africa.ghana, m.africa.mali
 *   m.<continent>             (prefix) every country on that continent, e.g. for camera.focus
 *   m.r.<region>              regions inside a country, e.g. m.r.ashanti
 *   m.p.<place>               a named city or town, e.g. m.p.accra
 *   m.<markId>, m.<routeId>   marks and routes the model defined
 *   m.water.<name>            lakes and rivers, e.g. m.water.lake_volta, m.water.volta
 *   m.lbl.<country>           a country's name label
 */
import type { BoardEl, Pt } from '../types';
import { BOARD_H, BOARD_W } from '../types';
import { Hand, r1 } from '../board/hand';

type Ring = number[]; // flat [lon*100, lat*100, ...]
interface Country { iso: string; name: string; alt: string[]; cont: string; sub: string; rings: Ring[] }
interface World { src: string; countries: Country[] }
interface Adm1 { src: string; regions: { name: string; rings: Ring[] }[] }
interface Places { places: [string, string, number, number, number, number, string?][] }
interface Water { lakes: { name: string; rings: Ring[] }[]; rivers: { name: string; lines: Ring[] }[] }

let world: Promise<World> | null = null;
let places: Promise<Places> | null = null;
let water: Promise<Water> | null = null;
const loadWorld = () => (world ||= import('../board/geo/world.json').then((m) => (m.default ?? m) as unknown as World));
const loadPlaces = () => (places ||= import('../board/geo/places.json').then((m) => (m.default ?? m) as unknown as Places));
const loadWater = () => (water ||= import('../board/geo/water.json').then((m) => (m.default ?? m) as unknown as Water));
async function loadAdm1(iso: string): Promise<Adm1 | null> {
  if (!/^[A-Z]{3}$/.test(iso)) return null;
  try { const m = await import(`../board/geo/adm1/${iso}.json`); return (m.default ?? m) as Adm1; } catch { return null; }
}

export const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\bregion\b|\bprovince\b|\bstate\b/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x';
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();

const CONT_NAMES: Record<string, string> = { AF: 'africa', EU: 'europe', AS: 'asia', NA: 'north_america', SA: 'south_america', OC: 'oceania', AN: 'antarctica' };
const CONT_LOOKUP: Record<string, string> = { africa: 'AF', europe: 'EU', asia: 'AS', 'north america': 'NA', 'south america': 'SA', oceania: 'OC', australia: 'OC', antarctica: 'AN', 'latin america': 'SA', americas: 'NA' };
const SUB_LOOKUP: Record<string, string[]> = {
  'west africa': ['Western Africa'], 'western africa': ['Western Africa'], 'east africa': ['Eastern Africa'], 'eastern africa': ['Eastern Africa'],
  'north africa': ['Northern Africa'], 'northern africa': ['Northern Africa'], 'southern africa': ['Southern Africa'], 'central africa': ['Middle Africa'],
  'middle east': ['Western Asia'], 'western asia': ['Western Asia'], 'southeast asia': ['South-Eastern Asia'], 'south east asia': ['South-Eastern Asia'],
  'south asia': ['Southern Asia'], 'east asia': ['Eastern Asia'], 'central asia': ['Central Asia'], 'western europe': ['Western Europe'],
  'eastern europe': ['Eastern Europe'], 'northern europe': ['Northern Europe'], 'southern europe': ['Southern Europe'], caribbean: ['Caribbean'],
  'central america': ['Central America'], 'sahel': ['Western Africa', 'Northern Africa'],
};
const ALIAS: Record<string, string> = {
  usa: 'United States of America', us: 'United States of America', 'united states': 'United States of America', america: 'United States of America',
  uk: 'United Kingdom', britain: 'United Kingdom', 'great britain': 'United Kingdom', england: 'United Kingdom', 'ivory coast': "Côte d'Ivoire",
  drc: 'Dem. Rep. Congo', 'dr congo': 'Dem. Rep. Congo', 'democratic republic of congo': 'Dem. Rep. Congo', burma: 'Myanmar', holland: 'Netherlands',
  'czech republic': 'Czechia', swaziland: 'eSwatini', eswatini: 'eSwatini', 'cape verde': 'Cabo Verde', 'east timor': 'Timor-Leste', russia: 'Russia',
  'south korea': 'South Korea', 'north korea': 'North Korea', gambia: 'The Gambia',
};

function findCountry(w: World, name: string): Country | null {
  const f = fold(ALIAS[fold(name)] ?? name);
  if (!f) return null;
  return w.countries.find((c) => fold(c.name) === f || c.alt.some((a) => fold(a) === f) || c.iso.toLowerCase() === f) ?? null;
}

/* ---------- projection ---------- */
type Proj = (lon: number, lat: number) => Pt;
function equalEarth(lon: number, lat: number): Pt {
  const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
  const p = Math.asin(M * Math.sin((lat * Math.PI) / 180)), p2 = p * p, p6 = p2 * p2 * p2;
  const x = ((lon * Math.PI) / 180) * Math.cos(p) / (M * (A1 + 3 * A2 * p2 + p6 * (7 * A3 + 9 * A4 * p2)));
  const y = p * (A1 + A2 * p2 + p6 * (A3 + A4 * p2));
  return [x, -y];
}

/* ---------- clipping: keep only what's inside the view, as open polylines ---------- */
function clipLine(pts: Pt[], x1: number, y1: number, x2: number, y2: number): Pt[][] {
  const inside = (p: Pt) => p[0] >= x1 && p[0] <= x2 && p[1] >= y1 && p[1] <= y2;
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  const cross = (a: Pt, b: Pt): Pt => {
    // Liang-Barsky for the boundary crossing from a (inside) toward b
    let t = 1;
    const dx = b[0] - a[0], dy = b[1] - a[1];
    if (dx > 0) t = Math.min(t, (x2 - a[0]) / dx); else if (dx < 0) t = Math.min(t, (x1 - a[0]) / dx);
    if (dy > 0) t = Math.min(t, (y2 - a[1]) / dy); else if (dy < 0) t = Math.min(t, (y1 - a[1]) / dy);
    return [a[0] + dx * t, a[1] + dy * t];
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (inside(p)) {
      if (!cur.length && i > 0) cur.push(cross(p, pts[i - 1]));
      cur.push(p);
    } else if (cur.length) {
      cur.push(cross(pts[i - 1], p));
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length > 1) out.push(cur);
  return out.filter((l) => l.length > 1);
}

const ringPts = (r: Ring): [number, number][] => { const o: [number, number][] = []; for (let i = 0; i < r.length; i += 2) o.push([r[i] / 100, r[i + 1] / 100]); return o; };
const ringArea = (p: Pt[]) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); };
function centroid(p: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const f = p[j][0] * p[i][1] - p[i][0] * p[j][1]; a += f; cx += (p[j][0] + p[i][0]) * f; cy += (p[j][1] + p[i][1]) * f; }
  if (Math.abs(a) < 1e-9) return p[0];
  return [cx / (3 * a), cy / (3 * a)];
}

/** Smooth path through dense points with a faint hand wobble; closed rings end with Z. */
function pathD(hand: Hand, pts: Pt[], closed: boolean, wob = 0.35) {
  let d = '';
  for (let i = 0; i < pts.length; i++) d += `${i ? 'L' : 'M'}${r1(pts[i][0] + hand.jt(wob))} ${r1(pts[i][1] + hand.jt(wob))}`;
  return closed ? d + 'Z' : d;
}

/** A smooth outline through the points (curves between midpoints), for the simplified look of multi-country maps. */
function smoothD(p: Pt[], closed: boolean) {
  const n = p.length;
  if (n < 3) return p.map((q, i) => `${i ? 'L' : 'M'}${r1(q[0])} ${r1(q[1])}`).join('') + (closed ? 'Z' : '');
  const m = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  if (closed) {
    const s0 = m(p[n - 1], p[0]);
    let d = `M${r1(s0[0])} ${r1(s0[1])}`;
    for (let i = 0; i < n; i++) { const e = m(p[i], p[(i + 1) % n]); d += `Q${r1(p[i][0])} ${r1(p[i][1])} ${r1(e[0])} ${r1(e[1])}`; }
    return d + 'Z';
  }
  let d = `M${r1(p[0][0])} ${r1(p[0][1])}`;
  for (let i = 1; i < n - 1; i++) { const e = m(p[i], p[i + 1]); d += `Q${r1(p[i][0])} ${r1(p[i][1])} ${r1(e[0])} ${r1(e[1])}`; }
  return d + `L${r1(p[n - 1][0])} ${r1(p[n - 1][1])}`;
}

/** Drop points closer than `min` board px to the previous kept point. */
function thin(pts: Pt[], min: number) {
  if (pts.length < 3) return pts;
  const o: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const l = o[o.length - 1]; if (Math.hypot(pts[i][0] - l[0], pts[i][1] - l[1]) >= min) o.push(pts[i]); }
  o.push(pts[pts.length - 1]);
  return o;
}

export interface MapSpec {
  id: string;
  ref?: string;
  x?: number; y?: number; w?: number; h?: number;
  show?: unknown;
  bbox?: unknown;
  label?: unknown;
  regions?: unknown;
  neighbors?: unknown;
  places?: unknown;
  water?: unknown;
  marks?: unknown;
  routes?: unknown;
  [k: string]: unknown;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s) => typeof s === 'string').map(String) : typeof v === 'string' ? [v] : []).slice(0, 40);

export async function buildMap(spec: MapSpec): Promise<{ elements: BoardEl[]; refs: Record<string, string> }> {
  const W = await loadWorld();
  const id = spec.id;
  const box = { x: num(spec.x, 12), y: num(spec.y, 44), w: num(spec.w, BOARD_W - 24), h: num(spec.h, 280) };
  box.w = Math.max(80, Math.min(BOARD_W - box.x - 4, box.w));
  box.h = Math.max(80, Math.min(BOARD_H - box.y - 4, box.h));
  const els: BoardEl[] = [];
  const refs: Record<string, string> = {};
  const hand = new Hand(id);

  /* what to show */
  const show = strs(spec.show).length ? strs(spec.show) : ['World'];
  let focus: Country[] = [];
  let worldView = false;
  for (const s of show) {
    const f = fold(s);
    if (f === 'world' || f === 'earth' || f === 'globe') { worldView = true; continue; }
    if (CONT_LOOKUP[f]) { focus.push(...W.countries.filter((c) => c.cont === CONT_LOOKUP[f])); continue; }
    if (SUB_LOOKUP[f]) { focus.push(...W.countries.filter((c) => SUB_LOOKUP[f].includes(c.sub))); continue; }
    const c = findCountry(W, s);
    if (c) focus.push(c);
  }
  focus = [...new Set(focus)];
  if (!focus.length && !Array.isArray(spec.bbox)) worldView = true;
  const single = focus.length === 1 && !worldView;

  /* the view, in lon/lat */
  let lon1 = 180, lat1 = 90, lon2 = -180, lat2 = -90;
  const grow = (lon: number, lat: number) => { lon1 = Math.min(lon1, lon); lon2 = Math.max(lon2, lon); lat1 = Math.min(lat1, lat); lat2 = Math.max(lat2, lat); };
  if (Array.isArray(spec.bbox) && spec.bbox.length === 4 && spec.bbox.every((n) => typeof n === 'number')) {
    const [a, b, c, d] = spec.bbox as number[];
    grow(Math.min(a, c), Math.min(b, d)); grow(Math.max(a, c), Math.max(b, d));
  } else if (worldView) { grow(-180, -58); grow(180, 84); }
  else for (const c of focus) {
    // ignore far-flung islands: only rings at least 5% of the country's main land count toward the view
    const rs = c.rings.map(ringPts);
    const big = Math.max(...rs.map(ringArea));
    rs.filter((r) => ringArea(r) >= big * 0.05 || focus.length > 3 && ringArea(r) >= big * 0.3).forEach((r) => r.forEach(([lo, la]) => grow(lo, la)));
  }
  // marks widen the view so they're on it
  const marks = (Array.isArray(spec.marks) ? spec.marks : []).slice(0, 12).map((m) => m as Record<string, unknown>)
    .filter((m) => typeof m.lat === 'number' && typeof m.lon === 'number' && typeof m.id === 'string')
    .map((m) => ({ id: slug(String(m.id)), label: String(m.label ?? m.id).slice(0, 40), lat: m.lat as number, lon: m.lon as number, km: num(m.radius_km, 0) }));
  if (!worldView) marks.forEach((m) => grow(m.lon, m.lat));
  const padLon = (lon2 - lon1) * (single ? 0.1 : 0.04) + 0.2, padLat = (lat2 - lat1) * (single ? 0.1 : 0.04) + 0.2;
  lon1 -= padLon; lon2 += padLon; lat1 -= padLat; lat2 += padLat;

  /* projection fitted to the box */
  const useEE = worldView || lon2 - lon1 > 140;
  const midLat = (lat1 + lat2) / 2;
  const k = Math.cos((midLat * Math.PI) / 180);
  const raw: Proj = useEE ? equalEarth : (lo, la) => [lo * k, -la];
  const corners = useEE
    ? [...Array(21)].flatMap((_, i) => [raw(lon1 + ((lon2 - lon1) * i) / 20, lat1), raw(lon1 + ((lon2 - lon1) * i) / 20, lat2), raw(lon1, lat1 + ((lat2 - lat1) * i) / 20), raw(lon2, lat1 + ((lat2 - lat1) * i) / 20)])
    : [raw(lon1, lat1), raw(lon2, lat2)];
  const px1 = Math.min(...corners.map((p) => p[0])), px2 = Math.max(...corners.map((p) => p[0]));
  const py1 = Math.min(...corners.map((p) => p[1])), py2 = Math.max(...corners.map((p) => p[1]));
  const s = Math.min(box.w / (px2 - px1), box.h / (py2 - py1));
  const ox = box.x + (box.w - (px2 - px1) * s) / 2 - px1 * s;
  const oy = box.y + (box.h - (py2 - py1) * s) / 2 - py1 * s;
  const P: Proj = (lo, la) => { const [a, b] = raw(lo, la); return [ox + a * s, oy + b * s]; };
  // the drawn area, for clipping (a little inside the box)
  const vx1 = Math.max(box.x, ox + px1 * s) - 1, vx2 = Math.min(box.x + box.w, ox + px2 * s) + 1;
  const vy1 = Math.max(box.y, oy + py1 * s) - 1, vy2 = Math.min(box.y + box.h, oy + py2 * s) + 1;
  const pxPerDeg = s * (useEE ? 1.34 * Math.PI / 180 * 0.9 : 1);
  const minSeg = useEE ? 0.9 : 0.7;
  const usedLabels: { x1: number; y1: number; x2: number; y2: number }[] = [];
  const free = (b: { x1: number; y1: number; x2: number; y2: number }) => !usedLabels.some((u) => b.x1 < u.x2 && b.x2 > u.x1 && b.y1 < u.y2 && b.y2 > u.y1);
  const overlap = (b: { x1: number; y1: number; x2: number; y2: number }) => usedLabels.reduce((a, u) => a + Math.max(0, Math.min(b.x2, u.x2) - Math.max(b.x1, u.x1)) * Math.max(0, Math.min(b.y2, u.y2) - Math.max(b.y1, u.y1)), 0);

  /* countries */
  const labelSet = new Set(strs(spec.label).slice(0, 8).map(fold)); // few labels read better than many
  // Labels on a big view are meant to be read after the camera zooms in on them. Work out that zoom
  // and size labels for it (k), so they read right once zoomed and never pile on top of each other.
  // The camera usually zooms on the continent those labels sit on (camera.focus "<id>.<continent>"),
  // so size labels for that zoom, using the engine's own fit rule, and keep pin names inside that frame.
  const ezPts: Pt[] = marks.map((m) => P(m.lon, m.lat));
  const conts = new Set<string>();
  for (const l of labelSet) {
    const c = findCountry(W, l);
    if (!c) continue;
    conts.add(c.cont);
    const rs = c.rings.map(ringPts);
    const big = rs.reduce((a, r) => (ringArea(r) > ringArea(a) ? r : a), rs[0]);
    const [lo, la] = centroid(big);
    ezPts.push(P(lo, la));
  }
  let ls = 1;
  let fr = { x1: -1e9, x2: 1e9 };
  if (ezPts.length >= 2 && (worldView || useEE || (lon2 - lon1) > 40)) {
    let bx1 = Infinity, bx2 = -Infinity, by1 = Infinity, by2 = -Infinity;
    if (conts.size === 1) {
      const ct = [...conts][0];
      for (const c of W.countries) {
        if (c.cont !== ct) continue;
        for (const r of c.rings) {
          const pts = ringPts(r).map(([lo, la]) => P(lo, la)).filter(([x, y]) => x >= vx1 && x <= vx2 && y >= vy1 && y <= vy2);
          if (!pts.length) continue;
          const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
          if (Math.max(...xs) - Math.min(...xs) < 1.6 && Math.max(...ys) - Math.min(...ys) < 1.6) continue; // not drawn
          bx1 = Math.min(bx1, ...xs); bx2 = Math.max(bx2, ...xs); by1 = Math.min(by1, ...ys); by2 = Math.max(by2, ...ys);
        }
      }
    }
    if (!(bx2 > bx1)) {
      const xs = ezPts.map((p) => p[0]), ys = ezPts.map((p) => p[1]);
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
      const hw = Math.max(20, Math.max(...xs) - Math.min(...xs)) * 0.9, hh = Math.max(20, Math.max(...ys) - Math.min(...ys)) * 0.9;
      bx1 = cx - hw; bx2 = cx + hw; by1 = cy - hh; by2 = cy + hh;
    }
    const bw = bx2 - bx1, bh = by2 - by1;
    const ez = Math.max(1, Math.min(5, BOARD_W / (bw * 1.25), BOARD_H / (bh * 1.25)));
    ls = Math.min(1, 1.1 / ez);
    const fcx = (bx1 + bx2) / 2, half = BOARD_W / ez / 2 - 2 / ez;
    fr = { x1: fcx - half, x2: fcx + half };
  }
  const focusSet = new Set(focus.map((c) => c.iso));
  // one country shows its neighbours faintly; a regional view shows only what was asked for, so it stays clean
  const neighbors = single ? spec.neighbors !== false : spec.neighbors === true;
  const countryEls: BoardEl[] = [];
  const centroids = new Map<string, Pt>();
  const nCountries = W.countries.length;
  for (const c of W.countries) {
    if (c.cont === 'AN' && !focusSet.has(c.iso) && !(Array.isArray(spec.bbox))) { if (worldView) continue; }
    const isFocus = worldView || focusSet.has(c.iso);
    if (!isFocus && !neighbors) continue;
    const cid = `${id}.${CONT_NAMES[c.cont] ?? 'other'}.${slug(c.name)}`;
    const parts: string[] = [];
    let best: Pt[] = [], bestA = 0;
    for (const r of c.rings) {
      const geo = ringPts(r);
      const pts = geo.map(([lo, la]) => P(lo, la));
      const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
      const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
      // several countries on one board: no specks, no tiny islands, coarser coasts (a single country keeps full detail)
      const small = single ? 1.6 : worldView ? 2.6 : isFocus ? 5 : 8;
      if (bw < small && bh < small) continue;
      if (Math.max(...xs) < vx1 || Math.min(...xs) > vx2 || Math.max(...ys) < vy1 || Math.min(...ys) > vy2) continue;
      const a = ringArea(pts);
      if (a > bestA) { bestA = a; best = pts; }
      const allIn = pts.every((p) => p[0] >= vx1 && p[0] <= vx2 && p[1] >= vy1 && p[1] <= vy2);
      const seg = single ? minSeg : worldView ? 1.5 : isFocus ? 2.4 : 3.6;
      if (allIn) parts.push(single ? pathD(hand, thin(pts, minSeg), true, 0.3) : smoothD(thin(pts, seg), true));
      else for (const l of clipLine([...pts, pts[0]], vx1, vy1, vx2, vy2)) parts.push(single ? pathD(hand, thin(l, minSeg), false, 0.2) : smoothD(thin(l, seg), false));
    }
    if (!parts.length) continue;
    const ctr = best.length ? centroid(best) : null;
    if (ctr) centroids.set(fold(c.name), ctr), c.alt.forEach((a) => centroids.set(fold(a), ctr));
    const el: BoardEl = { type: 'path', id: cid, ref: cid, d: parts.join(' '), closed: true, dur: isFocus ? (single ? 1.4 : 0.9) : 0.7, ...(isFocus ? {} : { thin: true }) };
    if (worldView && nCountries > 0) el.dur = 0.8;
    countryEls.push(el);
    refs[cid] = c.name;
    if (ctr && (labelSet.has(fold(c.name)) || c.alt.some((a) => labelSet.has(fold(a))) || (single && isFocus && labelSet.size === 0 && false))) {
      const size = Math.max(17, Math.min(22, Math.sqrt(bestA / (ls * ls)) / 4)) * ls;
      const tw = c.name.length * size * 0.45;
      const lid = `${id}.lbl.${slug(c.name)}`;
      // centre of the country, or nudged below or above it if a label is already there
      let dy = 0;
      for (const t of [0, 1.1, -1.1, 2.2]) {
        const b = { x1: ctr[0] - tw / 2, y1: ctr[1] + t * size - size * 0.8, x2: ctr[0] + tw / 2, y2: ctr[1] + t * size + size * 0.3 };
        if (free(b)) { dy = t * size; usedLabels.push(b); break; }
      }
      countryEls.push({ type: 'text', id: lid, ref: cid, x: r1(ctr[0]), y: r1(ctr[1] + dy + size * 0.35), text: c.name, size: +size.toFixed(2), anchor: 'middle', k: ls });
    } else if (!isFocus && ctr && single && neighbors && bestA > 400) {
      // neighbours get a small grey name so the learner can orient
      const lid = `${id}.lbl.${slug(c.name)}`;
      const cx = Math.max(vx1 + 30, Math.min(vx2 - 30, ctr[0])), cy = Math.max(vy1 + 14, Math.min(vy2 - 6, ctr[1]));
      countryEls.push({ type: 'text', id: lid, ref: cid, x: r1(cx), y: r1(cy), text: c.name, size: 11, style: 'faint', anchor: 'middle' });
    }
  }
  // focus countries first (they're what the lesson is about), then the rest
  countryEls.sort((a, b) => Number(!!(a as { thin?: boolean }).thin) - Number(!!(b as { thin?: boolean }).thin));
  els.push(...countryEls);

  /* regions inside the country */
  if (spec.regions && focus.length >= 1 && focus.length <= 3 && !worldView) {
    let src = '';
    for (const c of focus) {
      const a = await loadAdm1(c.iso);
      if (!a) continue;
      src = a.src;
      for (const reg of a.regions) {
        const rid = `${id}.r.${slug(reg.name)}`;
        const parts: string[] = [];
        let best: Pt[] = [], bestA = 0;
        for (const r of reg.rings) {
          const pts = ringPts(r).map(([lo, la]) => P(lo, la));
          const a2 = ringArea(pts);
          if (a2 < 2) continue;
          if (a2 > bestA) { bestA = a2; best = pts; }
          parts.push(pathD(hand, thin(pts, 0.6), true, 0.2));
        }
        if (!parts.length) continue;
        els.push({ type: 'path', id: rid, ref: rid, d: parts.join(' '), closed: true, accent: true, dur: 0.6 });
        refs[rid] = reg.name;
        if (best.length) centroids.set(fold(reg.name), centroid(best)), centroids.set(fold(reg.name.replace(/\s+(region|province|state)$/i, '')), centroid(best));
        if (best.length && [...labelSet].some((l) => l === fold(reg.name) || l === fold(reg.name.replace(/\s+(region|province|state)$/i, '')))) {
          const ctr = centroid(best);
          const txt = reg.name.replace(/\s+(Region|Province|State)$/, '');
          els.push({ type: 'text', id: `${rid}.t`, ref: rid, x: r1(ctr[0]), y: r1(ctr[1] + 4), text: txt, size: 13, anchor: 'middle' });
          usedLabels.push({ x1: ctr[0] - txt.length * 3, y1: ctr[1] - 8, x2: ctr[0] + txt.length * 3, y2: ctr[1] + 6 });
        }
      }
    }
    if (src) (spec as { _credit?: string })._credit = src;
  }

  /* water */
  if (spec.water) {
    const Wt = await loadWater();
    const want = new Set(strs(spec.water).map(fold));
    const any = spec.water === true;
    for (const l of Wt.lakes) {
      if (!any && !want.has(fold(l.name))) continue;
      const pts = ringPts(l.rings[0]).map(([lo, la]) => P(lo, la));
      if (!pts.every((p) => p[0] >= vx1 && p[0] <= vx2 && p[1] >= vy1 && p[1] <= vy2)) continue;
      if (ringArea(pts) < (any ? 30 : 4)) continue;
      const wid = `${id}.water.${slug(l.name || 'lake')}`;
      if (els.some((e) => e.id === wid)) continue;
      els.push({ type: 'path', id: wid, ref: wid, d: pathD(hand, thin(pts, 0.6), true, 0.2), closed: true, accent: true, dur: 0.8 });
      refs[wid] = l.name || 'a lake';
      centroids.set(fold(l.name), centroid(pts));
    }
    for (const rv of Wt.rivers) {
      if (!any && !want.has(fold(rv.name)) && !want.has(fold(rv.name + ' river')) && !want.has(fold('river ' + rv.name))) continue;
      const parts: string[] = [];
      let len = 0;
      for (const line of rv.lines) {
        const pts = ringPts(line).map(([lo, la]) => P(lo, la));
        for (const l of clipLine(pts, vx1, vy1, vx2, vy2)) { for (let i = 1; i < l.length; i++) len += Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1]); parts.push(pathD(hand, thin(l, 0.8), false, 0.15)); }
      }
      if (!parts.length || len < (any ? 40 : 6)) continue;
      const wid = `${id}.water.${slug(rv.name)}`;
      const prev = els.find((e) => e.id === wid);
      if (prev && prev.type === 'path') { prev.d += ' ' + parts.join(' '); continue; }
      els.push({ type: 'path', id: wid, ref: wid, d: parts.join(' '), accent: true, thin: true, dur: 0.9 });
      refs[wid] = /river/i.test(rv.name) ? rv.name : `the ${rv.name} river`;
    }
  }

  /* places and marks: a dot and a handwritten name, placed so names don't collide */
  const pin = (pid: string, label: string, p: Pt, big: boolean) => {
    if (p[0] < vx1 - 2 || p[0] > vx2 + 2 || p[1] < vy1 - 2 || p[1] > vy2 + 2) return false;
    els.push({ type: 'dot', id: pid, ref: pid, x: r1(p[0]), y: r1(p[1]), ...(big ? { big: true } : {}), k: ls });
    const size = 17 * ls;
    const tw = label.length * size * 0.42 + 4 * ls;
    const tries: [number, number, 'start' | 'end' | 'middle'][] = ([[7, 5, 'start'], [-7, 5, 'end'], [0, -9, 'middle'], [0, 19, 'middle'], [7, 16, 'start'], [-7, 16, 'end']] as [number, number, 'start' | 'end' | 'middle'][]).map(([a, b, c]) => [a * ls, b * ls, c]);
    let pick = tries[0], best = Infinity, bestB: { x1: number; y1: number; x2: number; y2: number } | null = null;
    for (const t of tries) {
      const x1 = t[2] === 'start' ? p[0] + t[0] : t[2] === 'end' ? p[0] + t[0] - tw : p[0] - tw / 2;
      const b = { x1, y1: p[1] + t[1] - size * 0.8, x2: x1 + tw, y2: p[1] + t[1] + 3 };
      const cost = overlap(b) + (b.x1 >= box.x - 2 && b.x2 <= BOARD_W - 2 && b.x1 >= fr.x1 && b.x2 <= fr.x2 ? 0 : 1e6);
      if (cost < best) { best = cost; pick = t; bestB = b; }
      if (cost === 0) break;
    }
    if (bestB) usedLabels.push(bestB);
    els.push({ type: 'text', id: `${pid}.t`, ref: pid, x: +(p[0] + pick[0]).toFixed(2), y: +(p[1] + pick[1]).toFixed(2), text: label, size: +size.toFixed(2), anchor: pick[2], k: ls });
    refs[pid] = label;
    return true;
  };
  const placeNames = strs(spec.places).slice(0, 14);
  const pointOf = new Map<string, Pt>();
  if (placeNames.length) {
    const PL = (await loadPlaces()).places;
    for (const n of placeNames) {
      const f = fold(n.split(',')[0]);
      const cands = PL.filter((p) => fold(p[0]) === f || (p[6] && fold(p[6]) === f));
      const hit = cands.find((p) => focusSet.has(p[1])) ?? cands[0];
      if (!hit) continue;
      const pid = `${id}.p.${slug(n.split(',')[0])}`;
      const pt = P(hit[2] / 100, hit[3] / 100);
      if (pin(pid, n.split(',')[0], pt, hit[5] === 2)) pointOf.set(fold(n.split(',')[0]), pt), pointOf.set(slug(n.split(',')[0]), pt);
    }
  }
  for (const m of marks) {
    const pid = `${id}.${m.id}`;
    const pt = P(m.lon, m.lat);
    if (m.km > 0) {
      const ry = (m.km / 111) * Math.abs(P(m.lon, m.lat + 1)[1] - pt[1]);
      const rx = ry * (useEE ? 1 : 1);
      if (rx > 4) els.push({ type: 'path', id: `${pid}.area`, ref: pid, d: `M${r1(pt[0] - rx)} ${r1(pt[1])} a${r1(rx)} ${r1(ry)} 0 1 0 ${r1(2 * rx)} 0 a${r1(rx)} ${r1(ry)} 0 1 0 ${r1(-2 * rx)} 0`, dashed: true, closed: true });
    }
    if (pin(pid, m.label, pt, false)) pointOf.set(m.id, pt), pointOf.set(fold(m.label), pt);
  }

  /* routes: a curved path; a mover (plane, ship, walker, dot) can ride it as it draws */
  for (const rr of (Array.isArray(spec.routes) ? spec.routes : []).slice(0, 6)) {
    const r = rr as Record<string, unknown>;
    const at = (v: unknown): Pt | null => {
      if (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number')) return P(v[1] as number, v[0] as number); // [lat, lon]
      if (typeof v !== 'string') return null;
      return pointOf.get(slug(v)) ?? pointOf.get(fold(v)) ?? centroids.get(fold(v)) ?? (() => { const c = findCountry(W, v); return c ? centroids.get(fold(c.name)) ?? null : null; })();
    };
    const a = at(r.from), b = at(r.to);
    if (!a || !b || typeof r.id !== 'string') continue;
    const rid = `${id}.${slug(r.id)}`;
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 4) continue;
    const bend = (typeof r.bend === 'number' ? r.bend : 0.22) * L;
    const c: Pt = [(a[0] + b[0]) / 2 - (dy / L) * bend, (a[1] + b[1]) / 2 + (dx / L) * bend];
    // stop just short of the target dot
    const t = 1 - Math.min(0.2, 6 / L);
    const end: Pt = [(1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0], (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1]];
    const ctrl: Pt = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t];
    const mover = ['plane', 'ship', 'walk', 'dot', 'camel', 'car'].includes(String(r.mover)) ? String(r.mover) : 'plane';
    els.push({ type: 'path', id: rid, ref: rid, d: `M${r1(a[0])} ${r1(a[1])} Q${r1(ctrl[0])} ${r1(ctrl[1])} ${r1(end[0])} ${r1(end[1])}`, dashed: r.dashed === true, mover, dur: Math.max(1.6, Math.min(3.2, L / 90)) });
    refs[rid] = String(r.label ?? `${r.from} to ${r.to}`).slice(0, 60);
    if (typeof r.label === 'string' && r.label.trim()) {
      const mx = 0.25 * a[0] + 0.5 * c[0] + 0.25 * b[0], my = 0.25 * a[1] + 0.5 * c[1] + 0.25 * b[1];
      const lt = r.label.slice(0, 30), sz = 15 * ls, tw = lt.length * sz * 0.42 + 4 * ls;
      const pref = mx < BOARD_W / 2 ? 1 : -1;
      const tries: [number, number][] = [[pref * 8, -6], [-pref * 8, -6], [pref * 8, 14], [-pref * 8, 14], [pref * 8, -20], [-pref * 8, -20]];
      let pick = tries[0], best = Infinity, bestB: { x1: number; y1: number; x2: number; y2: number } | null = null;
      for (const t of tries) {
        const x1 = t[0] > 0 ? mx + t[0] * ls : mx + t[0] * ls - tw;
        const b = { x1, y1: my + t[1] * ls - sz * 0.8, x2: x1 + tw, y2: my + t[1] * ls + 3 * ls };
        const inside = b.x1 >= fr.x1 && b.x2 <= fr.x2;
        const cost = overlap(b) + (inside ? 0 : 1e6);
        if (cost < best) { best = cost; pick = t; bestB = b; }
        if (cost === 0) break;
      }
      if (bestB) usedLabels.push(bestB);
      els.push({ type: 'text', id: `${rid}.t`, ref: rid, x: +(mx + pick[0] * ls).toFixed(2), y: +(my + pick[1] * ls).toFixed(2), text: lt, size: +sz.toFixed(2), anchor: pick[0] > 0 ? 'start' : 'end', style: 'accent', k: ls });
    }
  }

  /* small credit under the map */
  const credit = ['Map: Natural Earth', (spec as { _credit?: string })._credit].filter(Boolean).join(' · ');
  const firstLand = countryEls.find((e) => e.type === 'path');
  els.push({ type: 'text', id: `${id}.credit`, ...(firstLand ? { auto: [firstLand.id] } : {}), x: r1(Math.min(BOARD_W - 6, box.x + box.w)), y: r1(Math.min(BOARD_H - 3, vy2 + 10)), text: credit, size: 8, style: 'credit', anchor: 'end' });
  void pxPerDeg;
  return { elements: els, refs };
}
