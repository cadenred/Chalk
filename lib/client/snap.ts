/* Snap a question: read a photo into a small JPEG, and (for "Solve all") write the rest of a snapped lesson in the background. */
import { SOLVE_SEP } from '../solve';

export interface SnapQuestion { n: string; text: string; preview: string }

/** One lesson for the whole photo: the opened question first, then the rest in page order. Each is "Q<number>: text". */
export function snapQuery(qs: SnapQuestion[], first: number) {
  const per = Math.max(120, Math.floor(4300 / qs.length) - 14);
  const item = (q: SnapQuestion) => `Q${q.n.replace(/[^\w.()-]/g, '') || '?'}: ${q.text.slice(0, per)}`;
  return [qs[first], ...qs.filter((_, i) => i !== first)].map(item).join(SOLVE_SEP);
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

const running = new Set<string>();
/**
 * "Solve all": writes every step of the lesson (all questions) in the background, so each question opens instantly.
 * It keeps going while the student works through one question; they still open one question at a time.
 */
export async function writeRest(lessonId: string) {
  if (running.has(lessonId)) return;
  running.add(lessonId);
  try {
    let total = 1;
    for (let n = 0; n < total && n < 80; n++) {
      const st = await fetch(`/api/lessons/${lessonId}/steps/${n}`).catch(() => null);
      if (!st || !st.ok) break;
      const text = await st.text().catch(() => '');
      if (n === 0) {
        const o = text.split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } }).find((l) => l && l.type === 'outline');
        if (o && Array.isArray(o.chapters)) total = o.chapters.reduce((t: number, c: { steps?: unknown[] }) => t + (c.steps?.length || 0), 0) || 1;
      }
    }
  } finally { running.delete(lessonId); }
}
