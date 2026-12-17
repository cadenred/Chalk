/* Snap a question: read a photo into a small JPEG, keep the questions found for this visit, and
   (for "Solve all") write the rest of the answers in the background so each opens instantly. */

export interface SnapQuestion { n: string; text: string; preview: string }
export interface SnapSet { questions: SnapQuestion[]; lessons: Record<number, string>; done: number[]; all?: 'running' | 'stopped' | 'finished'; note?: string }

const KEY = 'chalk_snap';

export function loadSnap(): SnapSet | null {
  try { const s = sessionStorage.getItem(KEY); return s ? (JSON.parse(s) as SnapSet) : null; } catch { return null; }
}
export function saveSnap(s: SnapSet | null) {
  try { if (s) sessionStorage.setItem(KEY, JSON.stringify(s)); else sessionStorage.removeItem(KEY); } catch { /* ignore */ }
}
export function patchSnap(fn: (s: SnapSet) => void) {
  const s = loadSnap();
  if (!s) return null;
  fn(s);
  saveSnap(s);
  return s;
}
/** The snapped question this lesson belongs to (matched by id), if any. */
export function snapIndexOf(lessonId: string, slug?: string) {
  const s = loadSnap();
  if (!s) return -1;
  for (const [i, id] of Object.entries(s.lessons)) if (id === lessonId || (slug && id === slug)) return Number(i);
  return -1;
}

/** Shrinks a photo to a JPEG data URL (long side 1600px) so it uploads fast on a phone connection. */
export async function readPhoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('bad image')); i.src = url; });
    for (const max of [1600, 1200, 900]) {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      const g = c.getContext('2d');
      if (!g) throw new Error('no canvas');
      g.fillStyle = '#fff';
      g.fillRect(0, 0, c.width, c.height);
      g.drawImage(img, 0, 0, c.width, c.height);
      const out = c.toDataURL('image/jpeg', 0.82);
      if (out.length < 2_600_000) return out;
    }
    throw new Error('too big');
  } finally { URL.revokeObjectURL(url); }
}

let running = false;
/**
 * "Solve all": writes every question that isn't written yet, one at a time, in the background.
 * Each one is started the normal way, so each uses a lesson like any other (stops when the day's lessons run out).
 * It keeps going while the student reads another answer; they still open one question at a time.
 */
export async function solveAll() {
  if (running) return;
  running = true;
  patchSnap((s) => { s.all = 'running'; s.note = undefined; });
  try {
    for (;;) {
      const s = loadSnap();
      if (!s || s.all !== 'running') break;
      const i = s.questions.findIndex((_, k) => !s.lessons[k]);
      if (i < 0) { patchSnap((x) => { x.all = 'finished'; }); break; }
      const r = await fetch('/api/lessons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: s.questions[i].text, solve: true }) }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r || !r.ok || !j.id) { patchSnap((x) => { x.all = 'stopped'; x.note = r?.status === 402 || r?.status === 429 ? 'That used up today\u2019s lessons. The rest open when you pick them, or tomorrow.' : 'Couldn\u2019t write the rest. Pick one to open it.'; }); break; }
      patchSnap((x) => { x.lessons[i] = j.id; });
      // write every step now, so it opens instantly
      let total = 1;
      for (let n = 0; n < total; n++) {
        const st = await fetch(`/api/lessons/${j.id}/steps/${n}`).catch(() => null);
        if (!st || !st.ok) break;
        const text = await st.text().catch(() => '');
        if (n === 0) {
          const o = text.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((l) => l && l.type === 'outline');
          if (o && Array.isArray(o.chapters)) total = o.chapters.reduce((t: number, c: { steps?: unknown[] }) => t + (c.steps?.length || 0), 0) || 1;
        }
      }
    }
  } finally { running = false; }
}
export function stopSolveAll() { patchSnap((s) => { if (s.all === 'running') s.all = 'stopped'; }); }
