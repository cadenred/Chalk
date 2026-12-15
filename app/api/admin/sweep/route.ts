import { randomUUID } from 'crypto';
import { boardSvg } from '@/lib/board/snapshot';
import { drawsSomething, generateStep } from '@/lib/server/generate';
import { json, fail } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { env } from '@/lib/server/env';
import type { BoardEl, Line } from '@/lib/types';
import type { LessonRow } from '@/lib/server/store';
import { usageScope } from '@/lib/server/usage-scope';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Owner-only test sweep: write the first step of one topic with the real AI and return its board as a picture. Saves nothing, makes no speech. */
export async function POST(req: Request) {
  const u = await requireOwner();
  if (u instanceof Response) return u;
  const b = (await req.json().catch(() => null)) as { topic?: string; ai?: string } | null;
  const topic = String(b?.topic ?? '').trim().slice(0, 200);
  if (!topic) return fail(400, 'No topic.');
  const ai = b?.ai === 'gemini' ? 'gemini' : 'claude';
  if (ai === 'claude' && !env.anthropicKey) return fail(400, 'Set ANTHROPIC_API_KEY first.');
  if (ai === 'gemini' && !env.geminiKey) return fail(400, 'Set GEMINI_API_KEY first.');
  const lesson = { id: randomUUID(), query: topic, outline: null, status: 'generating', plays: 0, created_at: new Date().toISOString(), created_by: u.id } as unknown as LessonRow;
  const els: BoardEl[] = [];
  const says: string[] = [];
  let title = '';
  const emit = (l: Line) => {
    if (l.type === 'el') els.push(l.el);
    else if (l.type === 'seg') says.push(l.say);
    else if (l.type === 'step') title = l.title;
  };
  const t0 = Date.now();
  try {
    const r = await usageScope({ kind: 'sweep', userId: u.id, force: ai, priority: ai === 'claude', skipVoice: true }, () => generateStep(lesson, 0, emit));
    const paths = els.filter((e) => e.type === 'path').length;
    const photos = els.filter((e) => e.type === 'image').length;
    const kinds = Object.entries(r.kinds || {}).map(([k, v]) => `${v} ${k}`).join(', ');
    const hasMath = els.some((e) => e.type === 'math');
    const texts = els.filter((e) => e.type === 'text').length;
    return json({ ok: true, title: title || r.step.title, redone: !!r.redone, paths, photos, texts, plain: !drawsSomething(r.kinds || {}, 3), kinds, ms: Date.now() - t0, svg: boardSvg(els), imgs: els.filter((e) => e.type === 'image').map((e) => (e as { alt?: string }).alt || 'photo'), hasMath, say: says.slice(0, 3).join(' ') });
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : 'Failed', ms: Date.now() - t0 });
  }
}
