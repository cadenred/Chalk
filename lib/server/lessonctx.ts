import 'server-only';
import { staticLesson } from '../demo';
import type { Step } from '../types';
import { store } from './store';

/** Title, the requested step and all ref labels up to it, for asides. */
export async function lessonContext(id: string, idx: number): Promise<{ title: string; step: Step; refs: Record<string, string>; allRefs: Record<string, string>; knows: (ref: string) => boolean } | null> {
  let steps: Step[];
  let title: string;
  const st = staticLesson(id);
  if (st) { steps = st.steps; title = st.outline.title; }
  else {
    const l = await store.getLesson(id);
    if (!l) return null;
    title = l.title || l.query;
    steps = await store.allSteps(l.id);
  }
  const step = steps.find((s) => s.index === idx);
  if (!step) return null;
  const refs: Record<string, string> = {};
  const ids = new Set<string>();
  steps.filter((s) => s.index <= idx).forEach((s) => {
    Object.assign(refs, s.refs);
    s.elements.forEach((e) => {
      ids.add(e.id);
      if ((e as { ref?: string }).ref) ids.add((e as { ref?: string }).ref!);
      if (e.type === 'image') e.regions.forEach((r) => { refs[r.id] = r.label; ids.add(r.id); });
    });
  });
  // A ref is real if a step named it, or it's an element (or a part inside one, like "c1.R1" in circuit "c1").
  const knows = (ref: string) => ref in refs || ids.has(ref) || [...ids].some((i) => ref.startsWith(i + '.'));
  // The prompts only get labels for what is still on the board (since the last clear), capped,
  // so questions late in a long lesson don't resend the whole lesson.
  const upTo = steps.filter((s) => s.index <= idx).sort((a, b) => a.index - b.index);
  let from = 0;
  upTo.forEach((s, i) => { if (s.clear) from = i; });
  const onBoard: Record<string, string> = {};
  upTo.slice(from).forEach((s) => {
    Object.assign(onBoard, s.refs);
    s.elements.forEach((e) => { if (e.type === 'image') e.regions.forEach((r) => { onBoard[r.id] = r.label; }); });
  });
  const keep = Object.entries(onBoard).slice(-80);
  return { title, step, refs: Object.fromEntries(keep), allRefs: refs, knows };
}
