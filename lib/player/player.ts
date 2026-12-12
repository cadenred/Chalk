/* Lesson player: steps, segments, asides, recaps, breaks and resume.
 * The board is driven imperatively; React only renders the chrome from `view`. */
import type { BoardEngine } from '../board/engine';
import type { Cmd, Outline, Seg, Step } from '../types';
import { LiveSegs, LiveStep } from './stream';
import { SegRun, hushSpeech } from './voice';

export interface AskContext {
  lessonTitle: string;
  stepTitle: string;
  said: string[];
  board: ReturnType<BoardEngine['summary']>;
}

export interface LessonSource {
  readonly live: boolean;
  getStep(i: number): LiveStep;
  peek(i: number): LiveStep | undefined;
  simpler(step: Step): LiveSegs;
  explain(step: Step, ref: string, label: string, mentions: string[]): LiveSegs;
  ask(step: Step, question: string, ctx: AskContext): LiveSegs;
  onOutline(fn: (o: Outline) => void): void;
  outline: Outline | null;
}

export type Card =
  | null
  | { kind: 'wait'; step: number }
  | { kind: 'recap'; chapter: number; title: string; items: string[]; cur: number; last: boolean }
  | { kind: 'break'; long: boolean }
  | { kind: 'end'; live: boolean }
  | { kind: 'error'; message: string; code: string };

export interface OutlineRow { idx: number; chapter: number; chapterTitle: string; title: string; state: 'cur' | 'done' | 'ready' | 'prep'; secs?: number }

export interface PlayerView {
  title: string;
  live: boolean;
  caption: string;
  captionAside: boolean;
  step: number;
  stepCount: number;
  progress: number[];
  statusLeft: string;
  statusRight: '' | 'prep' | 'writing' | 'ready' | 'last';
  paused: boolean;
  asideLabel: string | null;
  card: Card;
  rows: OutlineRow[];
}

export interface PlayerOpts {
  lessonId: string;
  title: string;
  board: BoardEngine;
  source: LessonSource;
  startAt?: number;
  muted?: boolean;
  onProgressSave?: (step: number | null) => void;
  onExit?: () => void;
  onNeed?: (what: 'auth' | 'credits', message: string) => void;
}

/* ---------- Track: plays a growing list of segments ---------- */
interface TrackSrc { segs: Seg[]; complete: boolean; error: string | null; errorCode: string | null; on(fn: () => void): () => void }
interface TrackOpts {
  aside?: boolean;
  muted: () => boolean;
  onCmd: (c: Cmd) => void;
  onSeg?: (i: number, n: number, seg: Seg) => void;
  onDone: () => void;
  onError?: (msg: string, code: string) => void;
  onStall?: (stalled: boolean) => void;
}
/** Adapts a streaming step to the Track interface. */
function stepSrc(live: LiveStep): TrackSrc {
  return {
    get segs() { return live.step.segs; },
    get complete() { return live.complete; },
    get error() { return live.error; },
    get errorCode() { return live.errorCode; },
    on: (fn) => live.on(fn),
  };
}

class Track {
  private src: TrackSrc;
  private o: TrackOpts;
  i = 0;
  private run: SegRun | null = null;
  paused = false;
  done = false;
  private off: (() => void) | null = null;
  private stalled = false;
  constructor(src: TrackSrc, o: TrackOpts) { this.src = src; this.o = o; }
  start(from = 0) {
    this.i = from;
    this.off = this.src.on(() => { if (this.stalled && !this.paused && !this.done) this.play(); });
    this.play();
  }
  private play() {
    if (this.done) return;
    const seg = this.src.segs[this.i];
    if (!seg) {
      if (this.src.error && !this.src.segs[this.i]) { this.stalled = false; this.o.onStall?.(false); this.finish(); this.o.onError?.(this.src.error, this.src.errorCode || 'gen'); return; }
      if (this.src.complete) { this.finish(); this.o.onDone(); return; }
      if (!this.stalled) { this.stalled = true; this.o.onStall?.(true); }
      return;
    }
    if (this.stalled) { this.stalled = false; this.o.onStall?.(false); }
    this.o.onSeg?.(this.i, this.src.segs.length, seg);
    const run = new SegRun({
      seg,
      muted: this.o.muted,
      onCmd: this.o.onCmd,
      onEnd: () => { if (this.run !== run || this.done) return; this.run = null; this.i++; if (!this.paused) this.play(); },
    });
    this.run = run;
    run.start();
  }
  pause() { if (this.paused || this.done) return; this.paused = true; this.run?.pause(); }
  resume() {
    if (!this.paused || this.done) return;
    this.paused = false;
    if (this.run) this.run.resume(); else this.play();
  }
  setMuted(m: boolean) { this.run?.setMuted(m); }
  get isStalled() { return this.stalled; }
  private finish() { this.done = true; this.off?.(); this.off = null; }
  stop() { this.finish(); this.paused = true; this.run?.stop(); this.run = null; }
}

const BREAK_AFTER_MS = 7 * 60 * 1000;
const LONG_SESSION_MS = 25 * 60 * 1000;

export class Player {
  private o: PlayerOpts;
  private b: BoardEngine;
  private src: LessonSource;
  view: PlayerView;
  private listeners = new Set<(v: PlayerView) => void>();
  private main: Track | null = null;
  private aside: Track | null = null;
  private side: Track | null = null;
  private muted: boolean;
  private stepOff: (() => void) | null = null;
  private waitOff: (() => void) | null = null;
  private lastBreak = Date.now();
  private sessionStart = Date.now();
  private destroyed = false;
  private asideResume = false;
  private holdWasPlaying: boolean | null = null;
  private introDone = false;

  constructor(o: PlayerOpts) {
    this.o = o;
    this.b = o.board;
    this.src = o.source;
    this.muted = !!o.muted;
    this.view = {
      title: o.title, live: o.source.live, caption: '', captionAside: false, step: -1, stepCount: 0, progress: [],
      statusLeft: '', statusRight: '', paused: false, asideLabel: null, card: null, rows: [],
    };
    this.src.onOutline((ol) => this.applyOutline(ol));
    if (this.src.outline) this.applyOutline(this.src.outline, true);
  }

  /* ---------- view plumbing ---------- */
  subscribe(fn: (v: PlayerView) => void) { this.listeners.add(fn); fn(this.view); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<PlayerView>) {
    this.view = { ...this.view, ...p };
    this.listeners.forEach((f) => f(this.view));
  }
  private refresh() {
    const v = this.view;
    const i = v.step;
    const ol = this.src.outline;
    const chTitle = (s: number) => { const r = this.rowsMeta()[s]; return r ? r.chapterTitle : ''; };
    let right: PlayerView['statusRight'] = '';
    if (i < 0) right = this.src.live ? 'prep' : '';
    else if (this.src.live) {
      if (i + 1 >= v.stepCount) right = 'last';
      else right = this.src.peek(i + 1)?.complete ? 'ready' : 'writing';
    }
    this.set({
      title: ol?.title || v.title,
      statusLeft: i < 0 ? 'Outline' : `Step ${i + 1} of ${v.stepCount || '…'}${chTitle(i) ? ' · ' + chTitle(i) : ''}`,
      statusRight: right,
      paused: this.isPaused(),
      rows: this.rows(),
    });
  }
  private rowsMeta() {
    const ol = this.src.outline;
    const out: { chapter: number; chapterTitle: string; title: string }[] = [];
    ol?.chapters.forEach((c, ci) => c.steps.forEach((t) => out.push({ chapter: ci, chapterTitle: c.title, title: t })));
    return out;
  }
  private rows(): OutlineRow[] {
    return this.rowsMeta().map((r, idx) => {
      const s = this.src.peek(idx);
      const state: OutlineRow['state'] = idx === this.view.step ? 'cur' : idx < this.view.step ? 'done' : s?.complete || !this.src.live ? 'ready' : 'prep';
      const secs = s?.complete ? Math.round(s.step.segs.reduce((t, g) => t + g.say.split(/\s+/).length / 2.6 + 0.6, 0)) : undefined;
      return { idx, ...r, title: s?.step.title || r.title, state, secs };
    });
  }
  private applyOutline(ol: Outline, quiet = false) {
    const n = ol.chapters.reduce((t, c) => t + c.steps.length, 0);
    const progress = Array.from({ length: n }, (_, k) => (k < this.view.step ? 1 : k === this.view.step ? this.view.progress[k] ?? 0 : 0));
    this.view = { ...this.view, stepCount: n, progress, title: ol.title };
    if (!quiet) this.refresh();
  }
  private setProg(i: number, f: number) {
    const p = this.view.progress.slice();
    for (let k = 0; k < p.length; k++) p[k] = k < i ? 1 : k === i ? f : 0;
    this.set({ progress: p });
  }
  private isPaused() {
    const t = this.activeTrack();
    return !t || t.paused || t.done;
  }
  private activeTrack() { return this.aside && !this.aside.done ? this.aside : this.main; }
  private currentStep(): Step | null { return this.view.step >= 0 ? this.src.peek(this.view.step)?.step ?? null : null; }

  /* ---------- start ---------- */
  start() {
    const at = this.o.startAt ?? 0;
    if (this.src.live && at === 0) this.intro();
    else this.goStep(at, at > 0);
    this.refresh();
  }

  /** Live lessons: sketch the plan while step 1 is written (the ~5 s head start). */
  private intro() {
    const s0 = this.src.getStep(0);
    this.set({ statusRight: 'prep' });
    let introStarted = false;
    const tryGo = () => {
      if (this.destroyed || this.view.step >= 0) return;
      if (s0.error && !s0.step.segs.length) { this.fail(s0.error, s0.errorCode || 'gen'); return; }
      if (this.introDone && s0.step.segs.length > 0) { off(); this.goStep(0); }
    };
    const startIntro = (ol: Outline) => {
      if (introStarted) return;
      introStarted = true;
      const els = [
        { type: 'text' as const, id: 'intro.t', x: 22, y: 70, text: ol.title, size: ol.title.length > 22 ? 26 : 32 },
        ...ol.chapters.slice(0, 5).map((c, k) => ({ type: 'text' as const, id: `intro.${k}`, x: 30, y: 125 + k * 40, text: `${k + 1}  ${c.title}`, size: 24 })),
      ];
      this.b.defineAll(els);
      const seg: Seg = {
        say: `Sure. ${ol.title}. Here's the plan.`,
        do: [{ at: 0, op: 'scene.board.draw', id: 'intro.t' }, ...ol.chapters.slice(0, 5).map((_, k) => ({ at: 3 + k, op: 'scene.board.draw', id: `intro.${k}` }))],
      };
      this.main = new Track(LiveSegs.of([seg]), {
        muted: () => this.muted,
        onCmd: (c) => this.b.run(c),
        onSeg: (_i, _n, sg) => this.set({ caption: sg.say, captionAside: false }),
        onDone: () => { this.introDone = true; tryGo(); },
      });
      this.main.start();
    };
    const off = s0.on(() => { if (this.src.outline) startIntro(this.src.outline); tryGo(); });
    if (this.src.outline) startIntro(this.src.outline);
    // if the outline never arrives (old stored lessons), start as soon as step 1 has something
    setTimeout(() => { if (!introStarted) { this.introDone = true; tryGo(); } }, 9000);
  }

  private fail(message: string, code: string) {
    if (code === '401') this.o.onNeed?.('auth', message);
    if (code === '402') this.o.onNeed?.('credits', message);
    this.set({ card: { kind: 'error', message, code } });
  }

  /* ---------- steps ---------- */
  async goStep(i: number, rebuild = false) {
    if (this.destroyed) return;
    this.stopTracks();
    this.waitOff?.(); this.waitOff = null;
    const live = this.src.getStep(i);
    if (!live.step.segs.length && !live.complete) {
      if (live.error) return this.fail(live.error, live.errorCode || 'gen');
      this.set({ card: { kind: 'wait', step: i }, caption: '' });
      this.waitOff = live.on(() => {
        if (live.step.segs.length || live.error) { this.waitOff?.(); this.waitOff = null; this.goStep(i, true); }
      });
      return;
    }
    if (live.error && !live.step.segs.length) return this.fail(live.error, live.errorCode || 'gen');
    this.set({ card: null, asideLabel: null });
    this.b.closePanel(true);
    if (rebuild) {
      const ok = await this.rebuildTo(i);
      if (!ok || this.destroyed) return;
    }
    this.view = { ...this.view, step: i };
    this.o.onProgressSave?.(i);
    const st = live.step;
    this.stepOff?.();
    this.b.defineAll(st.elements);
    this.stepOff = live.on(() => { this.b.defineAll(live.step.elements); this.refresh(); });
    if (st.clear && !rebuild) this.b.clear();
    else if (st.clear) this.b.clear(true);
    this.main = new Track(stepSrc(live), {
      muted: () => this.muted,
      onCmd: (c) => this.b.run(c),
      onSeg: (k, n, seg) => { this.set({ caption: seg.say, captionAside: false }); this.setProg(i, live.complete ? (k + 1) / n : Math.min(0.9, (k + 1) / Math.max(n + 2, 6))); },
      onDone: () => this.stepDone(i),
      onError: (m, c) => this.fail(m, c),
      onStall: (s) => s && this.set({ caption: '' }),
    });
    this.main.start();
    if (i + 1 < this.view.stepCount || this.view.stepCount === 0) {
      const nx = this.src.getStep(i + 1);
      nx.on(() => this.refresh());
    }
    this.refresh();
  }

  /** Redraw everything that should already be on the board before step i, instantly. */
  private async rebuildTo(i: number) {
    let s = i;
    const need: LiveStep[] = [];
    while (s >= 0) {
      const ls = this.src.getStep(s);
      if (s < i) need.unshift(ls);
      if (s === i && ls.step.clear) break;
      if (s < i && ls.complete && ls.step.clear) break;
      if (s < i && !ls.complete) {
        await new Promise<void>((res) => { const off = ls.on(() => { if (ls.complete || ls.error) { off(); res(); } }); });
        if (ls.step.clear) break;
      }
      s--;
    }
    if (this.destroyed) return false;
    this.b.clear(true);
    for (const ls of need) {
      this.b.defineAll(ls.step.elements);
      for (const seg of ls.step.segs) for (const c of [...seg.do].sort((a, b) => a.at - b.at)) this.b.run(c, true);
      this.b.hidePtr();
    }
    return true;
  }

  private stepDone(i: number) {
    const st = this.src.peek(i)?.step;
    const meta = this.rowsMeta();
    const last = i + 1 >= this.view.stepCount;
    const chapterEnds = !!st?.recap?.length || last || (meta[i + 1] && meta[i + 1].chapter !== meta[i]?.chapter);
    this.setProg(i, 1);
    if (chapterEnds && st?.recap?.length) return this.showRecap(i, st);
    if (last) return this.showEnd();
    this.goStep(i + 1);
  }

  private showRecap(i: number, st: Step) {
    this.b.hidePtr();
    this.b.closePanel(true);
    const meta = this.rowsMeta();
    const ch = meta[i]?.chapter ?? st.chapter;
    const items = st.recap || [];
    const last = i + 1 >= this.view.stepCount;
    this.set({ card: { kind: 'recap', chapter: ch, title: meta[i]?.chapterTitle || '', items, cur: -1, last }, caption: '' });
    this.side = new Track(LiveSegs.of([{ say: 'Quick recap.', do: [] }, ...items.map((t) => ({ say: t.replace(/[*_]/g, ''), do: [] }))]), {
      muted: () => this.muted,
      onCmd: () => {},
      onSeg: (k) => { const c = this.view.card; if (c && c.kind === 'recap') this.set({ card: { ...c, cur: k - 1 } }); },
      onDone: () => {},
    });
    this.side.start();
  }

  recapContinue() {
    const c = this.view.card;
    if (!c || c.kind !== 'recap') return;
    this.side?.stop();
    const i = this.view.step;
    if (c.last) return this.showEnd();
    const now = Date.now();
    if (now - this.lastBreak > BREAK_AFTER_MS) {
      this.set({ card: { kind: 'break', long: now - this.sessionStart > LONG_SESSION_MS } });
      return;
    }
    this.goStep(i + 1);
  }
  recapReplay() {
    const c = this.view.card;
    if (!c || c.kind !== 'recap') return;
    this.side?.stop();
    const first = this.rowsMeta().findIndex((r) => r.chapter === c.chapter);
    this.goStep(Math.max(0, first), true);
  }
  breakGo() { this.lastBreak = Date.now(); this.goStep(this.view.step + 1); }
  breakStop() {
    const next = this.view.step + 1;
    this.stopTracks();
    this.o.onProgressSave?.(next);
    this.o.onExit?.();
  }

  private showEnd() {
    this.o.onProgressSave?.(null);
    this.setProg(this.view.stepCount, 1);
    this.set({ card: { kind: 'end', live: this.src.live }, caption: '' });
  }

  /* ---------- controls ---------- */
  togglePlay() {
    const t = this.activeTrack();
    if (!t || t.done) return;
    if (t.paused) t.resume(); else t.pause();
    this.refresh();
  }
  pause() { const t = this.activeTrack(); if (t && !t.paused && !t.done) { t.pause(); this.refresh(); } }
  replayStep() { if (this.view.step >= 0) this.goStep(this.view.step, true); }
  jump(i: number) {
    if (i === this.view.step) return;
    if (this.view.step < 0 && this.src.live) return;
    this.goStep(i, true);
  }
  setMuted(m: boolean) {
    this.muted = m;
    [this.main, this.aside, this.side].forEach((t) => t?.setMuted(m));
    if (m) hushSpeech();
  }

  /* ---------- asides ---------- */
  private mainPlaying() { return !!this.main && !this.main.paused && !this.main.done; }

  /** Push-to-talk pressed: pause now, the question text comes later. */
  holdForQuestion() {
    if (this.holdWasPlaying !== null) return true;
    if (this.view.step < 0 || !this.main) return false;
    this.holdWasPlaying = this.aside && !this.aside.done ? this.asideResume : this.mainPlaying();
    this.aside?.stop();
    this.aside = null;
    this.main.pause();
    this.refresh();
    return true;
  }
  releaseHold(resume: boolean) {
    const was = this.holdWasPlaying;
    this.holdWasPlaying = null;
    if (resume && was && this.main && !this.main.done) this.main.resume();
    this.refresh();
  }

  private runAside(src: LiveSegs, label: string, ref: string | undefined, resumeAfter: boolean) {
    if (this.view.step < 0 || !this.main) return;
    this.aside?.stop();
    this.main.pause();
    const st = this.currentStep();
    this.b.openPanel(this.b.panelFor(ref, st?.panel ?? 288));
    this.asideResume = resumeAfter;
    this.set({ asideLabel: label, caption: '', captionAside: true });
    const done = () => {
      if (this.aside !== tr) return;
      this.b.closePanel();
      this.aside = null;
      this.set({ asideLabel: null });
      if (resumeAfter && this.main && !this.main.done) {
        this.set({ caption: 'Back to the lesson.', captionAside: false });
        setTimeout(() => { if (!this.aside && this.main && this.main.paused) { this.main.resume(); this.refresh(); } }, 700);
      } else this.set({ caption: 'Paused. Press play to continue.', captionAside: false });
      this.refresh();
    };
    const tr: Track = new Track(src, {
      aside: true,
      muted: () => this.muted,
      onCmd: (c) => this.b.run(c),
      onSeg: (_k, _n, seg) => this.set({ caption: seg.say, captionAside: true }),
      onDone: () => setTimeout(done, 900),
      onError: (m, c) => {
        if (c === '401') this.o.onNeed?.('auth', m);
        else if (c === '402') this.o.onNeed?.('credits', m);
        this.set({ caption: m, captionAside: true });
        setTimeout(done, 2200);
      },
    });
    this.aside = tr;
    tr.start();
    this.refresh();
  }

  skipAside() {
    if (!this.aside) return;
    const tr = this.aside;
    tr.stop();
    this.aside = null;
    this.b.closePanel();
    this.set({ asideLabel: null });
    if (this.asideResume && this.main && !this.main.done) this.main.resume();
    this.refresh();
  }

  simpler() {
    const st = this.currentStep();
    if (!st || this.aside) return;
    this.runAside(this.src.simpler(st), 'Simpler version', undefined, this.mainPlaying());
  }

  ask(question: string) {
    const st = this.currentStep();
    const resume = this.holdWasPlaying ?? this.mainPlaying();
    this.holdWasPlaying = null;
    if (!st) return;
    const said = st.segs.slice(0, (this.main?.i ?? 0) + 1).map((s) => s.say);
    const segs = this.src.ask(st, question, { lessonTitle: this.view.title, stepTitle: st.title, said, board: this.b.summary(this.allRefs()) });
    this.runAside(segs, 'You asked: ' + question, undefined, resume);
  }

  /** All ref labels known so far (refs persist on the board across steps). */
  allRefs() {
    const out: Record<string, string> = {};
    for (let k = 0; k <= Math.max(this.view.step, 0); k++) {
      const s = this.src.peek(k)?.step;
      if (!s) continue;
      Object.assign(out, s.refs);
      s.elements.forEach((e) => { if (e.type === 'image') e.regions.forEach((r) => (out[r.id] = r.label)); });
    }
    return out;
  }
  labelFor(ref: string): string | null {
    const all = this.allRefs();
    if (all[ref]) return all[ref];
    for (let k = this.view.step; k >= 0; k--) {
      const e = this.src.peek(k)?.step.elements.find((x) => x.ref === ref && x.type === 'text');
      if (e && e.type === 'text') return e.text.replace(/_/g, '');
    }
    return null;
  }

  /** Tap or circle on the board. */
  explain(ref: string) {
    const st = this.currentStep();
    if (!st) return;
    const label = this.labelFor(ref);
    if (!label) return;
    const resume = this.aside && !this.aside.done ? this.asideResume : this.mainPlaying();
    const mentions = this.mentions(ref);
    this.runAside(this.src.explain(st, ref, label, mentions), `How did ${label.replace(/_/g, '')} come up?`, ref, resume);
  }

  /** Sentences in which a ref was drawn, pointed at or ringed. */
  private mentions(ref: string) {
    const out: string[] = [];
    for (let k = 0; k <= this.view.step; k++) {
      const s = this.src.peek(k)?.step;
      if (!s) continue;
      const idRef = new Map(s.elements.map((e) => [e.id, e.ref]));
      for (const seg of s.segs) {
        if (seg.do.some((c) => c.ref === ref || (c.id && (idRef.get(c.id) === ref || c.id === ref || ref.startsWith(c.id + '.'))))) out.push(seg.say);
      }
    }
    return out.slice(-6);
  }

  /* ---------- teardown ---------- */
  private stopTracks() {
    [this.main, this.aside, this.side].forEach((t) => t?.stop());
    this.main = this.aside = this.side = null;
    hushSpeech();
  }
  destroy() {
    this.destroyed = true;
    this.stopTracks();
    this.stepOff?.();
    this.waitOff?.();
    this.listeners.clear();
  }
}
