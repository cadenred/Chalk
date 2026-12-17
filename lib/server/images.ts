import 'server-only';
/* Web images for lessons: Wikimedia Commons first, Openverse as fallback.
 * Both serve openly licensed images with attribution data. Claude (vision)
 * then finds the parts the lesson wants to point at. */
import type { ImageEl, ImageRegion, ImageSource } from '../types';
import { cleanArtist, creditLine } from '../credit';
import { allowedImage, safeLink } from '../imagehosts';
import { aiOn, env, provider } from './env';
import { helpersOnClaude, parseJsonLine, quickText } from './ai';

export interface FoundImage { url: string; width: number; height: number; credit: string; sourceUrl: string; source: ImageSource }

// Tags become spaces, so "<span>Anonymous</span><span>Unknown author</span>" doesn't run together.
const strip = (s: string) => s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/\s+/g, ' ').trim();
const fileTitle = (t: string) => t.replace(/^File:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').trim();

// Wikimedia asks API clients for a descriptive User-Agent with a way to reach them; without one,
// requests can be throttled or refused. Fall back to the site's own address.
const UA = /set WIKIMEDIA_USER_AGENT/.test(env.wikimediaUA) ? `ChalkLessons/1.0 (${env.siteUrl})` : env.wikimediaUA;

async function wikimedia(q: string, photo = false): Promise<FoundImage[]> {
  const u = new URL('https://commons.wikimedia.org/w/api.php');
  Object.entries({
    action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: '10',
    gsrsearch: photo ? `${q} filetype:bitmap` : `${q} filetype:bitmap|drawing`, prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: photo ? '1280' : '960', // 960 is one of Wikimedia's standard thumbnail sizes (others get resized or throttled)
  }).forEach(([k, v]) => u.searchParams.set(k, v));
  const res = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(3500) });
  if (!res.ok) return [];
  const j = (await res.json()) as { query?: { pages?: Record<string, { index?: number; title: string; imageinfo?: { thumburl?: string; thumbwidth?: number; thumbheight?: number; mime: string; descriptionurl: string; extmetadata?: Record<string, { value: string }> }[] }> } };
  const pages = Object.values(j.query?.pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  const out: FoundImage[] = [];
  for (const p of pages) {
    const ii = p.imageinfo?.[0];
    if (!ii?.thumburl || !/image\/(jpeg|png|svg|webp)/.test(ii.mime)) continue;
    if ((ii.thumbwidth || 0) < 240 || (ii.thumbheight || 0) < 160) continue; // icons and tiny scans
    const md = ii.extmetadata || {};
    const source: ImageSource = {
      title: (strip(md.ObjectName?.value || '') || fileTitle(p.title)).slice(0, 120),
      artist: cleanArtist(strip(md.Artist?.value || '')),
      license: strip(md.LicenseShortName?.value || '').slice(0, 40) || undefined,
      site: 'Wikimedia Commons',
      url: ii.descriptionurl,
    };
    out.push({ url: ii.thumburl, width: ii.thumbwidth || 800, height: ii.thumbheight || 600, credit: creditLine(source), sourceUrl: ii.descriptionurl, source });
  }
  return out;
}

async function openverse(q: string, photo = false): Promise<FoundImage[]> {
  const u = new URL('https://api.openverse.org/v1/images/');
  u.searchParams.set('q', q);
  u.searchParams.set('page_size', '10');
  u.searchParams.set('mature', 'false');
  if (photo) u.searchParams.set('category', 'photograph');
  const res = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(3500) });
  if (!res.ok) return [];
  const j = (await res.json()) as { results?: { url: string; title?: string; thumbnail?: string; width?: number; height?: number; creator?: string; license: string; license_version?: string; foreign_landing_url: string; provider?: string }[] };
  return (j.results || []).filter((r) => r.width && r.height).map((r) => {
    const lic = r.license.toLowerCase();
    const source: ImageSource = {
      title: r.title?.slice(0, 120),
      artist: cleanArtist(r.creator || ''),
      license: lic === 'pdm' || lic === 'cc0' ? 'Public domain' : `CC ${lic.toUpperCase()} ${r.license_version || ''}`.trim(),
      site: 'Openverse',
      url: r.foreign_landing_url,
    };
    return { url: r.url, width: r.width!, height: r.height!, credit: creditLine(source), sourceUrl: r.foreign_landing_url, source };
  });
}

export async function findImages(q: string): Promise<FoundImage[]> {
  // test hook (fake mode only): CHALK_FAKE_IMAGE="https://upload.wikimedia.org/...|800|600" answers every search with one picture
  if (env.fakeAi && process.env.CHALK_FAKE_IMAGE) {
    const [url, w, h] = process.env.CHALK_FAKE_IMAGE.split('|');
    const source: ImageSource = { title: q, artist: 'Test picture', license: 'CC0', site: 'Wikimedia Commons', url: 'https://commons.wikimedia.org/' };
    return [{ url, width: +w || 800, height: +h || 600, credit: creditLine(source), sourceUrl: source.url!, source }];
  }
  // Only images from allowed hosts, and only http(s) source links (see lib/imagehosts.ts).
  const safe = (list: FoundImage[]) => list.filter((i) => allowedImage(i.url) && !/\b(NC|ND)\b|noncommercial|noderiv/i.test(i.source.license || '')).map((i) => ({ ...i, sourceUrl: safeLink(i.sourceUrl) || '', source: { ...i.source, url: safeLink(i.source.url) } }));
  const tries = [q.trim()];
  // a long, specific query often finds nothing on Commons: fall back to its first few words
  const words = q.trim().split(/\s+/);
  if (words.length > 3) tries.push(words.slice(0, 3).join(' '));
  if (words.length > 2) tries.push(words.slice(0, 2).join(' '));
  // Body structures: Gray's Anatomy plates (public domain) are precise, labelled and free to use, so try them first
  if (/\b(anatom|artery|arteries|vein|nerve|muscle|bone|skeleton|ligament|tendon|brain|heart|lung|kidney|liver|spine|vertebra|skull|joint|plexus|gland|organ|nephron|intestine|muscular|vascular)\w*/i.test(q) && !/gray/i.test(q)) tries.unshift(`Gray's Anatomy ${q.trim()}`);
  // All searches run at once (each capped at 3.5 s); the first try that finds something wins, in order.
  const run = (f: () => Promise<FoundImage[]>, tag: string) => f().then(safe).catch((e) => { console.error(`[chalk] ${tag}`, e?.name === 'TimeoutError' ? 'timed out' : e); return [] as FoundImage[]; });
  const all = [...tries.map((t) => run(() => wikimedia(t), 'wikimedia')), run(() => openverse(q), 'openverse')];
  for (const pr of all) {
    const r = await pr;
    if (r.length) return r;
  }
  return [];
}

/**
 * A colourful photo for a library card: a real photograph (not a diagram, map or logo), wider than tall,
 * from Wikimedia Commons or Openverse, with its credit. Null when nothing good turns up.
 */
export async function findPhoto(q: string): Promise<FoundImage | null> {
  if (env.fakeAi && process.env.CHALK_FAKE_IMAGE) return (await findImages(q))[0] ?? null;
  const bad = /\b(map|diagram|logo|chart|graph|scheme|schematic|icon|flag|coat of arms|seal|svg|plan|drawing|table|text|page|scan|document|manuscript|stamp|screenshot|poster|banner|sign|label|collage)\b/i;
  // a paid app can't use NonCommercial or NoDerivatives licences
  const good = (i: FoundImage) => i.width >= i.height * 1.1 && i.width >= 640 && !bad.test(`${i.source.title || ''} ${i.url}`) && !/\b(NC|ND)\b|noncommercial|noderiv/i.test(i.source.license || '');
  const safe = (list: FoundImage[]) => list.filter((i) => allowedImage(i.url)).map((i) => ({ ...i, sourceUrl: safeLink(i.sourceUrl) || '', source: { ...i.source, url: safeLink(i.source.url) } }));
  const wiki = async (t: string) => (await wikimedia(t, true)).filter((i) => /\.jpe?g/i.test(i.url));
  // Commons' quality-rated photos first, then any photo; Openverse last
  const tries = [`${q} incategory:"Quality_images"`, q.trim()];
  const all = [...tries.map((t) => wiki(t).then(safe).catch(() => [] as FoundImage[])), openverse(q, true).then(safe).catch(() => [] as FoundImage[])];
  const seen = new Set<string>();
  const cands: FoundImage[] = [];
  for (const pr of all) for (const i of (await pr).filter(good)) if (!seen.has(i.url) && cands.length < 4) { seen.add(i.url); cands.push(i); }
  // only a photo that really shows the thing: the small AI looks at each candidate
  for (const c of cands) if (await showsSubject(c, q)) return c;
  return null;
}

/** Does this photo plainly show the subject (not a metaphor, not something nearby)? Asked of the small AI, which can see it. */
async function showsSubject(img: FoundImage, subject: string): Promise<boolean> {
  if (!aiOn || env.fakeAi) return true;
  try {
    const text = await within(quickText({
      model: env.quickModel, maxTokens: 60, effort: 'low', kind: 'image', helper: true,
      system: 'You check pictures for a study app. Reply with JSON only.',
      content: [
        { type: 'image', source: { type: 'url', url: img.url } },
        { type: 'text', text: `Is the main subject of this photo clearly and literally ${JSON.stringify(subject)}, so a student would recognise it at a glance? Not a symbol, metaphor or something merely related. Reply {"yes": true} or {"yes": false}.` },
      ],
    }), 8000, '');
    return parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''))?.yes === true;
  } catch { return false; }
}

/** Resolve with the promise, or with the fallback after ms milliseconds, whichever comes first. */
function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((res) => {
    const t = setTimeout(() => res(fallback), ms);
    p.then((v) => { clearTimeout(t); res(v); }, () => { clearTimeout(t); res(fallback); });
  });
}

interface PartReq { id: string; label: string; box?: number[] }

/** Ask Claude where each part is in the image, in pixels of the image as sent. */
async function locate(img: FoundImage, parts: PartReq[]): Promise<{ ok: boolean; boxes: Record<string, [number, number, number, number]> }> {
  if (env.fakeAi) {
    // recorded test lessons carry their own boxes (0..1 of the image), so the image tools can be tried without an AI key
    const boxes: Record<string, [number, number, number, number]> = {};
    for (const p of parts) if (Array.isArray(p.box) && p.box.length === 4) boxes[p.id] = [p.box[0] * img.width, p.box[1] * img.height, p.box[2] * img.width, p.box[3] * img.height];
    return { ok: true, boxes };
  }
  if (!parts.length || !aiOn) return { ok: true, boxes: {} };
  // Gemini is trained to give boxes as [ymin, xmin, ymax, xmax] scaled to 0..1000; ask in its own format.
  if (provider === 'gemini' && !helpersOnClaude) {
    const text = await quickText({
      model: env.lessonModel,
      maxTokens: 1500,
      effort: 'low',
      kind: 'image',
    helper: true,
      system: 'You locate parts of objects in images for a teaching app. Reply with one JSON object and nothing else.',
      content: [
        { type: 'image', source: { type: 'url', url: img.url } },
        { type: 'text', text: `Find each part listed in this image. If the image clearly does not show the thing these parts belong to, set "usable" to false.\n\nParts:\n${parts.map((p) => `- ${p.id}: ${p.label}`).join('\n')}\n\nReply as {"usable": true, "boxes": {"<id>": [ymin, xmin, ymax, xmax], ...}} with each box_2d normalised to 0-1000. Leave out parts you cannot see.` },
      ],
    });
    const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    if (!j) return { ok: true, boxes: {} };
    const boxes: Record<string, [number, number, number, number]> = {};
    for (const [k, v] of Object.entries((j.boxes as Record<string, unknown>) || {})) {
      if (!Array.isArray(v) || v.length < 4) continue;
      const [y1, x1, y2, x2] = v.map(Number);
      boxes[k] = [(x1 / 1000) * img.width, (y1 / 1000) * img.height, (x2 / 1000) * img.width, (y2 / 1000) * img.height];
    }
    return { ok: j.usable !== false, boxes };
  }
  const text = await quickText({
    model: env.lessonModel,
    maxTokens: 1500,
    effort: 'low',
    kind: 'image',
    helper: true,
    system: 'You locate parts of objects in images for a teaching app. Reply with one JSON object and nothing else.',
    content: [
      { type: 'image', source: { type: 'url', url: img.url } },
      {
        type: 'text',
        text: `The image is ${img.width}x${img.height} pixels. Give a tight bounding box, in pixels, for each part listed. If the image does not clearly show what the parts belong to, set "usable" to false.\n\nParts:\n${parts.map((p) => `- ${p.id}: ${p.label}`).join('\n')}\n\nReply as {"usable": true, "boxes": {"<id>": [x1, y1, x2, y2], ...}}. Leave out parts you cannot see.`,
      },
    ],
  });
  const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
  if (!j) return { ok: true, boxes: {} }; // couldn't read the reply: show the image without tappable parts rather than none
  return { ok: j.usable !== false, boxes: (j.boxes as Record<string, [number, number, number, number]>) || {} };
}

/** Resolve an image spec from the model into a board image with tappable regions. */
type ImgSpec = { id: string; ref?: string; query: string; x: number; y: number; w: number; h: number; parts: PartReq[] };

/** The subject alone: filler words dropped, at most two words ("a photo of a wind turbine on a hill" -> "wind turbine"). */
function shortQuery(q: string): string {
  const w = q.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter((x) => x && !/^(a|an|the|of|on|in|at|with|and|photo|photograph|picture|image|close|up|closeup|real|large|big|modern|view|showing)$/.test(x));
  return w.slice(0, 2).join(' ');
}

/** Resolve an image spec; if nothing usable turns up, try once more with just the subject's first two words. */
export async function resolveImage(spec: ImgSpec): Promise<ImageEl | null> {
  const first = await resolveImageOnce(spec);
  if (first) return first;
  const short = shortQuery(spec.query);
  if (!short || short === spec.query.trim().toLowerCase()) return null;
  console.log(`[chalk] image retry "${spec.query.slice(0, 40)}" -> "${short}"`);
  return resolveImageOnce({ ...spec, query: short });
}

async function resolveImageOnce(spec: ImgSpec): Promise<ImageEl | null> {
  const t0 = Date.now();
  const cands = await findImages(spec.query);
  const tFound = Date.now() - t0;
  // prefer pictures whose shape suits the space they'll fill
  const want = spec.w / spec.h;
  const ranked = cands.slice(0, 6).map((c, i) => ({ c, score: i + Math.abs(Math.log((c.width / c.height) / want)) * 2.5 })).sort((a, b) => a.score - b.score).map((r) => r.c);
  // The lesson waits for this picture, so locating its parts gets one try with a hard time limit.
  // If that runs out, the picture still shows, just without tappable parts.
  let first = true;
  for (const img of ranked.slice(0, 2)) {
    let located: Awaited<ReturnType<typeof locate>> = { ok: true, boxes: {} };
    if (first && spec.parts.length) {
      const tl = Date.now();
      located = await within(locate(img, spec.parts).catch((e) => { console.error('[chalk] locate', e); return { ok: true, boxes: {} }; }), 4500, { ok: true, boxes: {} });
      console.log(`[chalk] timing image "${spec.query.slice(0, 40)}" search=${tFound}ms locate=${Date.now() - tl}ms found=${cands.length} parts=${Object.keys(located.boxes).length}/${spec.parts.length}`);
    }
    first = false;
    if (!located.ok) continue;
    // fit the image into the box (contain), then map pixel boxes to board coordinates
    const s = Math.min(spec.w / img.width, spec.h / img.height);
    const iw = img.width * s, ih = img.height * s;
    const ox = spec.x + (spec.w - iw) / 2, oy = spec.y + (spec.h - ih) / 2;
    const regions: ImageRegion[] = [];
    for (const p of spec.parts) {
      const b = located.boxes[p.id];
      if (!Array.isArray(b) || b.length < 4) continue;
      const [x1, y1, x2, y2] = b.map(Number);
      const cx1 = Math.max(0, Math.min(img.width, Math.min(x1, x2))), cx2 = Math.max(0, Math.min(img.width, Math.max(x1, x2)));
      const cy1 = Math.max(0, Math.min(img.height, Math.min(y1, y2))), cy2 = Math.max(0, Math.min(img.height, Math.max(y1, y2)));
      if (cx2 - cx1 < 2 || cy2 - cy1 < 2) continue;
      regions.push({ id: p.id, label: p.label, x: Math.round(ox + cx1 * s), y: Math.round(oy + cy1 * s), w: Math.round((cx2 - cx1) * s), h: Math.round((cy2 - cy1) * s) });
    }
    return { type: 'image', id: spec.id, ref: spec.ref ?? spec.id, x: Math.round(ox), y: Math.round(oy), w: Math.round(iw), h: Math.round(ih), url: img.url, credit: img.credit, sourceUrl: img.sourceUrl, source: img.source, regions };
  }
  console.log(`[chalk] timing image "${spec.query.slice(0, 40)}" search=${tFound}ms found=${cands.length} none used`);
  return null;
}
