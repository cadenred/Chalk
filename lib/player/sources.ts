/* Where steps come from: the network (generated or stored lessons) or the bundled demo. */
import { staticLesson, DEMO, type StaticLesson } from '../demo';
import type { Outline, Seg, Step } from '../types';
import type { AskContext, LessonSource } from './player';
import { LiveSegs, LiveStep, streamSegs, streamStep } from './stream';

export class NetSource implements LessonSource {
  readonly live: boolean;
  outline: Outline | null;
  private id: string;
  private steps = new Map<number, LiveStep>();
  private outlineFns: ((o: Outline) => void)[] = [];
  private stepCount: number;
  constructor(id: string, live: boolean, outline: Outline | null) {
    this.id = id;
    this.live = live;
    this.outline = outline;
    this.stepCount = outline ? outline.chapters.reduce((t, c) => t + c.steps.length, 0) : 99;
  }
  onOutline(fn: (o: Outline) => void) { this.outlineFns.push(fn); }
  peek(i: number) { return this.steps.get(i); }
  getStep(i: number) {
    let s = this.steps.get(i);
    if (s) return s;
    s = new LiveStep(i);
    this.steps.set(i, s);
    if (i >= this.stepCount) { s.complete = true; return s; }
    this.load(s, 0);
    return s;
  }

  /** Throw away a failed step and write it again. */
  refetch(i: number) {
    const s = this.steps.get(i);
    if (!s) return this.getStep(i);
    s.reset();
    s.emit();
    this.load(s, 0);
    return s;
  }

  /** Stream a step; quietly try again (twice, backing off) if it fails before anything arrives. */
  private load(ls: LiveStep, attempt: number) {
    const i = ls.step.index;
    ls.quiet = attempt < 2;
    // ?finish=1 (owner pressed "Finish this lesson"): missing steps get written; otherwise an owner only sees what exists
    const finish = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('finish') === '1';
    streamStep(`/api/lessons/${encodeURIComponent(this.id)}/steps/${i}${finish ? '?finish=1' : ''}`, ls, {
      onOutline: (o) => {
        this.outline = o;
        this.stepCount = o.chapters.reduce((t, c) => t + c.steps.length, 0);
        this.outlineFns.forEach((f) => f(o));
      },
    }).then(() => {
      if (this.steps.get(i) !== ls || !ls.held) return;
      console.warn(`[chalk] step ${i + 1} attempt ${attempt + 1} failed: ${ls.held.message}`);
      const keepStage = ls.stage;
      ls.reset();
      ls.stage = keepStage;
      ls.emit();
      setTimeout(() => { if (this.steps.get(i) === ls) this.load(ls, attempt + 1); }, attempt === 0 ? 2000 : 6000);
    });
  }
  simpler(step: Step) {
    const out = new LiveSegs();
    streamSegs(`/api/lessons/${encodeURIComponent(this.id)}/simpler`, { step: step.index }, out);
    return out;
  }
  explain(step: Step, ref: string, label: string, mentions: string[]) {
    const out = new LiveSegs();
    streamSegs(`/api/lessons/${encodeURIComponent(this.id)}/explain`, { step: step.index, ref, label, mentions }, out);
    return out;
  }
  ask(step: Step, question: string, ctx: AskContext) {
    const out = new LiveSegs();
    streamSegs(`/api/lessons/${encodeURIComponent(this.id)}/ask`, { step: step.index, question, ...ctx }, out);
    return out;
  }
}

export class DemoSource implements LessonSource {
  readonly live = false;
  private L: StaticLesson;
  outline;
  private steps;
  constructor(private id = 'demo') {
    this.L = staticLesson(id) ?? DEMO;
    this.outline = this.L.outline;
    this.steps = this.L.steps.map((s) => LiveStep.from(structuredClone(s)));
  }
  onOutline() {}
  peek(i: number) { return this.steps[i]; }
  getStep(i: number) { return this.steps[i] ?? LiveStep.from({ index: i, chapter: 0, title: '', clear: false, elements: [], segs: [], refs: {} }); }
  simpler(step: Step) { return LiveSegs.of(step.simpler ?? []); }
  explain(_step: Step, ref: string, label: string) {
    const x = this.L.explain[ref];
    if (!x) return LiveSegs.of([{ say: `That's ${label}.`, do: [{ at: 0, op: 'scene.board.highlight', ref }] }]);
    const title = x.label.replace(/_/g, '');
    const seg: Seg = { say: `How did ${title} come up? ${x.say}`, do: [{ at: 0, op: 'scene.board.highlight', ref }, { at: 1, op: 'scene.pointer.at', ref }, { at: 3, op: 'scene.board.note', text: x.note }] };
    return LiveSegs.of([seg]);
  }
  ask(step: Step, question: string, ctx: AskContext) {
    const out = new LiveSegs();
    streamSegs(`/api/lessons/${encodeURIComponent(this.id)}/ask`, { step: step.index, question, ...ctx }, out);
    return out;
  }
}
