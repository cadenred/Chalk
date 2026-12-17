import 'server-only';
/* Keep going after a lesson ends, or change direction mid-lesson. Plans the new steps with the small model,
 * then writes them into the learner's own lesson (or a private copy, so library lessons never change). */
import { parseJsonLine, quickText } from './ai';
import { env } from './env';
import { admin } from './supabase';
import { store, type LessonRow } from './store';
import type { Outline, Step } from '../types';

export type SteerKind = 'redirect' | 'continue' | 'question' | 'unrelated' | 'unclear';
export interface SteerPlan { kind: SteerKind; instruction: string; chapter: string; steps: string[] }

const SYSTEM = `You help Creide, an app that teaches with short narrated whiteboard lessons, follow what a learner says.
You get the lesson's outline, where the learner is, what they said, and the mode.
Decide what they want:
- "redirect": they want the rest taught differently (another method, an example, more visual, slower, step-by-step maths, a different angle, skip ahead, focus on one part).
- "continue": the lesson is over (or nearly) and they want to go further on the SAME topic (a deeper point, a related follow-on, practice).
- "I don't want X, teach me Y", "I said teach me...", "can't you teach...", or any wish to learn something different from what the lesson is doing now is ALWAYS a redirect (when Y is related to the lesson's topic or goal, even loosely, as with a lesson titled "how to become a billionaire" that drifted into arithmetic) or "unrelated" (a wholly different subject). Never "question" for these, and never "unclear" when the wish is stated.
- A correction is a "redirect": if they push back on what the lesson has been teaching ("no, I mean...", "that's not what I asked", "I actually want to know how to really do it"), the lesson went the wrong way. Replan the rest around what they actually meant, even when it sounds like a question. Read their words against the lesson's title and the last steps.
- "question": a normal question about what's on screen that a short answer covers (only in mode "auto"; never when they are correcting or complaining about the lesson).
- "unrelated": a different topic that deserves its own new lesson.
- "unclear": you can't tell what they want changed.
For redirect or continue, plan the new steps: a short chapter title and 2 to 5 step titles (redirect: replacing the rest of the lesson from where they are; continue: added after the end). Step titles are short (max 8 words).
Write "instruction" as one clear sentence telling the teacher how to teach from now on (e.g. "Use a worked example with real numbers before any formula.").
Reply with ONE JSON object only: {"kind":"...","instruction":"...","chapter":"...","steps":["..."]}`;

export async function planSteer(o: { title: string; outline: Outline; at: number; text: string; mode: 'auto' | 'redirect' | 'continue' }): Promise<SteerPlan> {
  const flat = o.outline.chapters.flatMap((c) => c.steps.map((s) => `${c.title}: ${s}`));
  const content = `Lesson: ${JSON.stringify(o.title)}
Steps:
${flat.map((s, i) => `${i + 1}. ${s}${i === o.at ? '   <- learner is here' : ''}`).join('\n')}
Mode: ${o.mode}${o.mode === 'redirect' ? ' (they asked to change how it is taught or corrected the lesson; answer redirect unless it is clearly another topic)' : o.mode === 'continue' ? ' (the lesson ended; answer continue unless it is clearly another topic)' : ''}
Learner said: ${JSON.stringify(o.text)}`;
  if (env.fakeAi) return { kind: o.mode === 'auto' ? 'redirect' : o.mode, instruction: o.text, chapter: o.mode === 'continue' ? 'Going further' : 'Your way', steps: ['A new angle', 'Putting it together'] };
  const text = await quickText({ model: env.quickModel, system: SYSTEM, content, maxTokens: 500, effort: 'low', kind: 'intent', helper: true });
  const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, '')) as Record<string, unknown> | null;
  const kinds: SteerKind[] = ['redirect', 'continue', 'question', 'unrelated', 'unclear'];
  let kind = (kinds.includes(j?.kind as SteerKind) ? j!.kind : 'unclear') as SteerKind;
  if (o.mode !== 'auto' && kind === 'question') kind = o.mode;
  const steps = (Array.isArray(j?.steps) ? (j!.steps as unknown[]) : []).map((s) => String(s).slice(0, 80)).filter(Boolean).slice(0, 5);
  if ((kind === 'redirect' || kind === 'continue') && steps.length < 1) kind = 'unclear';
  return { kind, instruction: String(j?.instruction || o.text).slice(0, 300), chapter: String(j?.chapter || (kind === 'continue' ? 'Going further' : 'Your way')).slice(0, 60), steps };
}

/** First `keep` steps of the outline, then the new chapter. */
export function newOutline(ol: Outline, keep: number, chapter: string, steps: string[]): Outline {
  const chapters: Outline['chapters'] = [];
  let left = keep;
  for (const c of ol.chapters) {
    if (left <= 0) break;
    const s = c.steps.slice(0, left);
    chapters.push({ title: c.title, steps: s });
    left -= s.length;
  }
  chapters.push({ title: chapter, steps });
  return { ...ol, chapters };
}

/** A private copy of a lesson with its first `keep` steps, owned by the learner. The original never changes. */
export async function privateCopy(src: { query: string; title: string | null; subject: string | null; outline: Outline; id?: string }, steps: Step[], userId: string, keep: number) {
  const db = admin();
  const { data, error } = await db.from('lessons').insert({
    query: src.query, title: src.title, subject: src.subject, outline: src.outline, created_by: userId, status: 'generating',
    hidden: true, hidden_reason: 'personal', parent_id: src.id && /^[0-9a-f-]{36}$/i.test(src.id) ? src.id : null,
  }).select('id').single();
  if (error) throw error;
  const id = data.id as string;
  const rows = steps.filter((s) => s.index < keep).map((s) => ({ lesson_id: id, idx: s.index, status: 'ready', data: s }));
  if (rows.length) { const { error: e2 } = await db.from('lesson_steps').insert(rows); if (e2) throw e2; }
  return id;
}

/** Rewrite the learner's own lesson from step `keep` on. */
export async function rewriteOwn(lesson: LessonRow, keep: number) {
  await admin().from('lesson_steps').delete().eq('lesson_id', lesson.id).gte('idx', keep);
}

export const appendGuide = (old: string | null | undefined, add: string) => (old ? `${old}\n- ${add}` : `- ${add}`).slice(-1200);
