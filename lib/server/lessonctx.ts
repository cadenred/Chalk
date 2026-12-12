import 'server-only';
import { DEMO, DEMO_ID } from '../demo';
import type { Step } from '../types';
import { store } from './store';

/** Title, the requested step and all ref labels up to it, for asides. */
export async function lessonContext(id: string, idx: number): Promise<{ title: string; step: Step; refs: Record<string, string> } | null> {
  let steps: Step[];
  let title: string;
  if (id === DEMO_ID) { steps = DEMO.steps; title = DEMO.outline.title; }
  else {
    const l = await store.getLesson(id);
    if (!l) return null;
    title = l.title || l.query;
    steps = await store.allSteps(l.id);
  }
  const step = steps.find((s) => s.index === idx);
  if (!step) return null;
  const refs: Record<string, string> = {};
  steps.filter((s) => s.index <= idx).forEach((s) => {
    Object.assign(refs, s.refs);
    s.elements.forEach((e) => { if (e.type === 'image') e.regions.forEach((r) => (refs[r.id] = r.label)); });
  });
  return { title, step, refs };
}
