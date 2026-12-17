/* Builds Creide's compact map data from Natural Earth (public domain) and
 * geoBoundaries regions (per-country open licenses, via @paramira/geo-packs data).
 * Usage: node build-geo.mjs <naturalEarthGeojsonDir> <geoPacksDataDir> <outDir>
 * Coordinates are stored as integers: lon*100, lat*100 (about 1 km). */
import fs from 'fs';
import path from 'path';

const [NE, GP, OUT] = process.argv.slice(2);
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
fs.mkdirSync(path.join(OUT, 'adm1'), { recursive: true });

function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy);
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      // closed rings start and end on the same point: measure distance from it instead
      const d = L < 1e-12 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / L;
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const q = (r) => { const o = []; let px, py; for (const [x, y] of r) { const X = Math.round(x * 100), Y = Math.round(y * 100); if (X === px && Y === py) continue; o.push(X, Y); px = X; py = Y; } return o; };
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const lines = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
const ringArea = (r) => { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]); return Math.abs(a / 2); };

/* ---------- countries ---------- */
const CONT = { Africa: 'AF', Asia: 'AS', Europe: 'EU', 'North America': 'NA', 'South America': 'SA', Oceania: 'OC', Antarctica: 'AN', 'Seven seas (open ocean)': 'OC' };
const countries = [];
for (const f of rd(path.join(NE, 'ne_50m_admin_0_countries.geojson')).features) {
  const p = f.properties;
  const rings = [];
  const ps = polys(f.geometry);
  const big = Math.max(...ps.map((poly) => ringArea(poly[0])));
  for (const poly of ps) {
    const outer = poly[0];
    if (ringArea(outer) < 0.02 && ringArea(outer) < big) continue; // specks (< ~15 km across), but never a country's main land
    const s = dp(outer, big < 0.5 ? 0.004 : 0.025);
    if (s.length >= 3) rings.push(q(s));
  }
  if (!rings.length) continue;
  const alt = [...new Set([p.NAME_LONG, p.ADMIN, p.FORMAL_EN, p.NAME_ALT, p.NAME_EN, p.BRK_NAME, p.GEOUNIT].filter((n) => n && n !== p.NAME))];
  const name = p.NAME_LONG && p.NAME_LONG.length <= 16 ? p.NAME_LONG : p.NAME;
  countries.push({ iso: p.ADM0_A3, name, alt: [...new Set([p.NAME, ...alt])].filter((n) => n !== name), cont: CONT[p.CONTINENT] || 'OC', sub: p.SUBREGION, rings });
}
fs.writeFileSync(path.join(OUT, 'world.json'), JSON.stringify({ src: 'Natural Earth 1:50m (public domain)', countries }));

/* ---------- regions (adm1), from topojson ---------- */
function topoDecode(t) {
  const [sx, sy] = t.transform ? t.transform.scale : [1, 1];
  const [tx, ty] = t.transform ? t.transform.translate : [0, 0];
  const arcs = t.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return t.transform ? [x * sx + tx, y * sy + ty] : [dx, dy]; }); });
  const arc = (i) => (i < 0 ? arcs[~i].slice().reverse() : arcs[i]);
  const ring = (ids) => { const out = []; ids.forEach((i, k) => { const a = arc(i); out.push(...(k ? a.slice(1) : a)); }); return out; };
  const obj = Object.values(t.objects)[0];
  return obj.geometries.map((g) => ({ props: g.properties || {}, polys: g.type === 'Polygon' ? [g.arcs.map(ring)] : g.type === 'MultiPolygon' ? g.arcs.map((p) => p.map(ring)) : [] }));
}
const index = rd(path.join(GP, 'index.json'));
const lic = {};
for (const e of Array.isArray(index.countries) ? index.countries : Object.values(index.countries || {})) {
  const iso = (e.cell || '').split('/')[1];
  if (iso) lic[iso] = [e.adm1License, e.adm1Source].filter(Boolean).join(', ').replace(/Creative Commons Attribution-ShareAlike/g, 'CC BY-SA').replace(/Creative Commons Attribution/g, 'CC BY').replace(/Open Data Commons Open Database License/g, 'ODbL').replace(/Open Street Map|OpenStreetMap/g, 'OpenStreetMap').slice(0, 90);
}
let nAdm = 0;
for (const f of fs.readdirSync(path.join(GP, 'countries'))) {
  const m = f.match(/^([A-Z]{3})\.adm1\.topo\.json$/);
  if (!m) continue;
  const feats = topoDecode(rd(path.join(GP, 'countries', f)));
  let x1 = 1e9, y1 = 1e9, x2 = -1e9, y2 = -1e9;
  feats.forEach((ft) => ft.polys.forEach((p) => p[0].forEach(([x, y]) => { x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y); })));
  const tol = Math.max(0.004, Math.hypot(x2 - x1, y2 - y1) / 700);
  const regions = feats.map((ft) => ({
    name: String(ft.props.name || '').trim(),
    rings: ft.polys.map((p) => p[0]).filter((r) => ringArea(r) > tol * tol * 4).map((r) => q(dp(r, tol))).filter((r) => r.length >= 8),
  })).filter((r) => r.name && r.rings.length);
  if (!regions.length) continue;
  fs.writeFileSync(path.join(OUT, 'adm1', `${m[1]}.json`), JSON.stringify({ src: `Regions: geoBoundaries (${lic[m[1]] || 'open license'})`, regions }));
  nAdm++;
}

/* ---------- places ---------- */
const places = [];
for (const f of rd(path.join(NE, 'ne_10m_populated_places_simple.geojson')).features) {
  const p = f.properties;
  const cap = p.featurecla === 'Admin-0 capital' || p.adm0cap === 1 ? 2 : p.featurecla === 'Admin-1 capital' ? 1 : 0;
  if (!cap && (p.pop_max || 0) < 40000) continue;
  places.push([p.name, p.adm0_a3, Math.round(p.longitude * 100), Math.round(p.latitude * 100), p.pop_max || 0, cap, ...(p.nameascii && p.nameascii !== p.name ? [p.nameascii] : [])]);
}
places.sort((a, b) => b[4] - a[4]);
fs.writeFileSync(path.join(OUT, 'places.json'), JSON.stringify({ src: 'Natural Earth (public domain)', places }));

/* ---------- water ---------- */
const lakes = [];
const seenLake = new Set();
for (const f of rd(path.join(NE, 'ne_50m_lakes.geojson')).features) {
  for (const poly of polys(f.geometry)) { if (ringArea(poly[0]) < 0.05) continue; const k = poly[0][0].join(','); if (seenLake.has(k)) continue; seenLake.add(k); lakes.push({ name: f.properties.name || '', rings: [q(dp(poly[0], 0.02))] }); }
}
const rivers = {};
for (const f of rd(path.join(NE, 'ne_50m_rivers_lake_centerlines.geojson')).features) {
  const n = f.properties.name || '';
  if (!n || f.properties.featurecla === 'Lake Centerline') continue;
  for (const l of lines(f.geometry)) (rivers[n] ||= []).push(q(dp(l, 0.02)));
}
fs.writeFileSync(path.join(OUT, 'water.json'), JSON.stringify({ src: 'Natural Earth 1:50m (public domain)', lakes, rivers: Object.entries(rivers).map(([name, ls]) => ({ name, lines: ls })) }));
console.log('countries', countries.length, 'adm1', nAdm, 'places', places.length, 'lakes', lakes.length, 'rivers', Object.keys(rivers).length);
