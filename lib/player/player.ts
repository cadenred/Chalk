/* Lesson player: steps, segments, asides, recaps, breaks and resume.
 * The board is driven imperatively; React only renders the chrome from `view`. */
import type { BoardEngine } from '../board/engine';
import type { Cmd, Outline, Seg, Step } from '../types';
import { LiveSegs, LiveStep } from './stream';
import { SegRun, hushSpeech, segDuration } from './voice';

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
  /** Write a failed step again (network sources only). */
  refetch?(i: number): LiveStep;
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
  | { kind: 'qdone'; chapter: number; title: string; last: boolean }
  | { kind: 'break'; long: boolean }
  | { kind: 'end'; live: boolean }
  | { kind: 'error'; message: string; code: string; step?: number; detail?: string }
  | { kind: 'askfail'; question: string; message: string; code?: string }
  | { kind: 'unfinished'; message: string; step: number };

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
  /** The waiting bubble: shown while something is being written and nothing is playing. */
  thinking: { text: string; key: string; low?: boolean; slow?: string } | null;
}

export interface PlayerOpts {
  lessonId: string;
  title: string;
  board: BoardEngine;
  source: LessonSource;
  startAt?: number;
  /** Snapped questions: each chapter is one question; it stops at the end of each, never moving on by itself. */
  solve?: boolean;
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
  onCmd: (c: Cmd, instant?: boolean) => void;
  onSeg?: (i: number, n: number, seg: Seg) => void;
  onTick?: (i: number, t: number) => void;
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
  private startOff = 0;
  private tick = 0;
  start(from = 0, offset = 0) {
    this.i = from;
    this.startOff = offset;
    this.off = this.src.on(() => { if (this.stalled && !this.paused && !this.done) this.play(); });
    if (this.o.onTick) this.tick = window.setInterval(() => { if (this.run && !this.paused) this.o.onTick!(this.i, this.run.time); }, 200);
    this.play();
  }
  /** Seconds into the current segment. */
  get segTime() { return this.run ? this.run.time : 0; }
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
    const startAt = this.startOff;
    this.startOff = 0;
    const run = new SegRun({
      seg,
      startAt,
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
  private finish() { this.done = true; this.off?.(); this.off = null; clearInterval(this.tick); }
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
      statusLeft: '', statusRight: '', paused: false, asideLabel: null, card: null, rows: [], thinking: null,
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

  /* ---------- the waiting bubble ---------- */
  private stageText(i: number, stage: string | null) {
    switch (stage) {
      case 'read': return 'Reading your question';
      case 'plan': return 'Planning the lesson';
      case 'circuit': return 'Working out the circuit';
      case 'image': return 'Finding a picture';
      case 'map': return 'Drawing the map';
      case 'voice': return 'Getting the voice ready';
      default: return i === 0 ? (stage === 'first' ? 'Getting the first step ready' : 'Reading your question') : `Getting step ${i + 1} ready`;
    }
  }
  private think(i: number | null, live?: LiveStep) {
    if (i === null) { if (this.view.thinking) this.set({ thinking: null }); return; }
    const text = this.stageText(i, live?.stage ?? null);
    const key = `${i}:${text}`;
    if (this.view.thinking?.key !== key) this.set({ thinking: { text, key, low: i > 0 } });
  }

  /** Live lessons: sketch the plan while step 1 is written (the ~5 s head start). */
  private intro() {
    const s0 = this.src.getStep(0);
    let introStarted = false;
    let narrating = false;
    const tryGo = () => {
      if (this.destroyed || this.view.step >= 0) return;
      if (s0.error && !s0.step.segs.length) { off(); this.think(null); this.fail(s0.error, s0.errorCode || 'gen', 0); return; }
      if (this.introDone && s0.step.segs.length > 0) { off(); this.goStep(0); return; }
      // nothing to look at: show what's happening
      if (!narrating) this.think(0, s0);
    };
    const startIntro = (ol: Outline) => {
      if (introStarted) return;
      introStarted = true;
      if (this.introDone) return; // retrying: the plan was already shown
      narrating = true;
      this.think(null);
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
        onCmd: (c, inst) => this.b.run(c, inst),
        onSeg: (_i, _n, sg) => this.set({ caption: sg.say, captionAside: false }),
        onDone: () => { this.introDone = true; narrating = false; this.set({ caption: '' }); tryGo(); },
      });
      this.main.start();
    };
    const off = s0.on(() => { if (this.src.outline) startIntro(this.src.outline); tryGo(); });
    if (this.src.outline) startIntro(this.src.outline);
    tryGo();
    // if the outline never arrives (old stored lessons), start as soon as step 1 has something
    setTimeout(() => { if (!introStarted) { this.introDone = true; tryGo(); } }, 9000);
  }

  private fail(message: string, code: string, step?: number) {
    this.think(null);
    if (code === '401') this.o.onNeed?.('auth', message);
    if (code === '402') this.o.onNeed?.('credits', message);
    // a half-made lesson opened by the owner: stop at what exists, offer to finish it
    if (code === 'unfinished') { this.set({ card: { kind: 'unfinished', message, step: step ?? 0 } }); return; }
    if (step == null || ['401', '402', '404', '410'].includes(code)) { this.set({ card: { kind: 'error', message, code } }); return; }
    const n = this.view.stepCount;
    const generic = /something went wrong|^HTTP \d+$/i.test(message);
    const head = step === 0
      ? "This lesson couldn't be started."
      : `Step ${step + 1}${n ? ` of ${n}` : ''} couldn't be written. ${step === 1 ? 'Step 1 is' : `Steps 1 to ${step} are`} safe.`;
    this.set({ card: { kind: 'error', message: head, code, step, detail: generic ? undefined : message } });
  }

  /** Write a failed step again and carry on from it. Never restarts the lesson. */
  retryStep(i: number) {
    if (!this.src.refetch) return this.goStep(i, true);
    this.set({ card: null });
    this.src.refetch(i);
    if (i === 0 && this.view.step < 0) { this.introDone = true; this.intro(); return; }
    this.goStep(i, true);
  }

  /* ---------- steps ---------- */
  async goStep(i: number, rebuild = false, at?: { k: number; off: number }) {
    if (this.destroyed) return;
    this.stopTracks();
    this.waitOff?.(); this.waitOff = null;
    const live = this.src.getStep(i);
    if (!live.step.segs.length && !live.complete) {
      if (live.error) return this.fail(live.error, live.errorCode || 'gen', i);
      // hold the last frame and show what's being written
      this.set({ card: null, caption: '' });
      this.think(i, live);
      this.waitOff = live.on(() => {
        if (live.step.segs.length || live.error) { this.waitOff?.(); this.waitOff = null; this.goStep(i, true, at); }
        else this.think(i, live);
      });
      return;
    }
    if (live.error && !live.step.segs.length) return this.fail(live.error, live.errorCode || 'gen', i);
    this.think(null);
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
    // seeking into the middle: everything said before the start point appears at once
    const from = at ? Math.min(at.k, Math.max(0, st.segs.length - 1)) : 0;
    for (let k = 0; k < from; k++) for (const c of [...st.segs[k].do].sort((a, b) => a.at - b.at)) this.b.run(c, true);
    this.main = new Track(stepSrc(live), {
      muted: () => this.muted,
      onCmd: (c, inst) => this.b.run(c, inst),
      onSeg: (_k, _n, seg) => this.set({ caption: seg.say, captionAside: false }),
      onTick: (k, t) => this.setProg(i, this.stepFrac(live, k, t)),
      onDone: () => this.stepDone(i),
      onError: (m, c) => this.fail(m, c, i),
      onStall: (s) => { if (s) { this.set({ caption: '' }); this.think(i, live); } else this.think(null); },
    });
    this.main.start(from, at && from === at.k ? at.off : 0);
    // write ahead: the next step starts writing as soon as this one starts playing
    const rm = this.o.solve ? this.rowsMeta() : null;
    // snapped questions: don't start writing the next question until the student picks it
    if ((i + 1 < this.view.stepCount || this.view.stepCount === 0) && !(rm && rm[i + 1] && rm[i + 1].chapter !== rm[i]?.chapter)) {
      const nx = this.src.getStep(i + 1);
      const warmed = new Set<string>();
      // fetch the next step's narration ahead of time, so it's cached (and plays at once) when we get there
      const warm = () => {
        const nc = typeof navigator !== 'undefined' ? (navigator as Navigator & { connection?: { saveData?: boolean } }).connection : undefined;
        if (nc?.saveData) return;
        for (const sg of nx.step.segs) {
          const src = sg.audio?.src;
          if (src && !src.startsWith('data:') && !warmed.has(src)) { warmed.add(src); fetch(src).catch(() => {}); }
        }
      };
      nx.on(() => { this.refresh(); warm(); });
      warm();
    }
    this.refresh();
  }

  /* ---------- time within a step (for progress and seeking) ---------- */
  private durs(live: LiveStep) { return live.step.segs.map(segDuration); }
  private stepFrac(live: LiveStep, k: number, t: number) {
    const d = this.durs(live);
    const total = d.reduce((a, b) => a + b, 0) || 1;
    const before = d.slice(0, k).reduce((a, b) => a + b, 0);
    const f = Math.min(1, (before + Math.min(t, d[k] ?? 0)) / total);
    return live.complete ? f : Math.min(0.92, f * 0.85);
  }
  /** Where a fraction of step i lands: segment index and seconds into it. */
  private locate(live: LiveStep, frac: number) {
    const d = this.durs(live);
    let t = Math.max(0, Math.min(1, frac)) * d.reduce((a, b) => a + b, 0);
    for (let k = 0; k < d.length; k++) {
      if (t < d[k] || k === d.length - 1) return { k, off: Math.max(0, Math.min(t, d[k] - 0.3)) };
      t -= d[k];
    }
    return { k: 0, off: 0 };
  }
  private nowIn(live: LiveStep) {
    const d = this.durs(live);
    const k = this.main?.i ?? 0;
    return d.slice(0, k).reduce((a, b) => a + b, 0) + (this.main?.segTime ?? 0);
  }
  /** True if step i has something to play. */
  isWritten(i: number) {
    const s = this.src.peek(i);
    return !!s && (s.step.segs.length > 0 || (!this.src.live && s.complete));
  }

  /** Jump to a point inside a step (0..1). */
  seek(i: number, frac: number) {
    if (i < 0 || i >= (this.view.stepCount || 1)) return false;
    if (this.view.step < 0 && this.src.live) return false;
    const live = this.src.getStep(i);
    if (!live.step.segs.length) { this.goStep(i, true); return live.complete || !!live.error; }
    const at = this.locate(live, frac);
    const wasPaused = this.isPaused() && !this.view.card;
    this.aside?.stop(); this.aside = null;
    this.goStep(i, true, at).then(() => { if (wasPaused) this.pause(); });
    this.setProg(i, this.stepFrac(live, at.k, at.off));
    return true;
  }
  /** Skip back or forward by seconds, crossing into the neighbouring step when needed. */
  seekBy(dt: number) {
    const i = this.view.step;
    if (i < 0) return;
    const live = this.src.getStep(i);
    const d = this.durs(live);
    const total = d.reduce((a, b) => a + b, 0) || 1;
    const t = this.nowIn(live) + dt;
    if (t < 0 && i > 0 && this.isWritten(i - 1)) {
      const prev = this.src.getStep(i - 1);
      const pt = this.durs(prev).reduce((a, b) => a + b, 0);
      return this.seek(i - 1, Math.max(0, (pt + t) / (pt || 1)));
    }
    if (t >= total && live.complete) return this.nextStep();
    return this.seek(i, Math.max(0, Math.min(t, total - 0.5)) / total);
  }
  prevStep() {
    const i = this.view.step;
    if (i < 0) return;
    const live = this.src.getStep(i);
    if (this.nowIn(live) > 3 || i === 0) return this.seek(i, 0);
    return this.seek(i - 1, 0);
  }
  /** Returns false when the next step isn't written yet. */
  nextStep() {
    const i = this.view.step;
    if (i < 0 || i + 1 >= this.view.stepCount) return false;
    if (!this.isWritten(i + 1)) return false;
    return this.seek(i + 1, 0);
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
    if (this.o.solve && chapterEnds) return this.showQdone(i);
    if (chapterEnds && st?.recap?.length) return this.showRecap(i, st);
    if (last) return this.showEnd();
    this.goStep(i + 1);
  }

  /** A snapped question is finished: stop and wait for the student. */
  private showQdone(i: number) {
    this.b.hidePtr();
    this.b.closePanel(true);
    const meta = this.rowsMeta();
    this.set({ card: { kind: 'qdone', chapter: meta[i]?.chapter ?? 0, title: meta[i]?.chapterTitle || '', last: i + 1 >= this.view.stepCount }, caption: '' });
  }
  /** Watch the finished question again from its first step. */
  qReplay() {
    const c = this.view.card;
    if (!c || c.kind !== 'qdone') return;
    const first = this.rowsMeta().findIndex((r) => r.chapter === c.chapter);
    this.goStep(Math.max(0, first), true);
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
  replayStep() { if (this.view.step >= 0) this.seek(this.view.step, 0); }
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

  private askSeq = 0;
  private pendingAsk: { q: string; resume: boolean } | null = null;
  private onlineOff: (() => void) | null = null;

  private runAside(src: LiveSegs, label: string, ref: string | undefined, resumeAfter: boolean, question?: string) {
    if (this.view.step < 0 || !this.main) return;
    this.aside?.stop();
    this.main.pause();
    // Three-dot bubble while the answer is on its way: Thinking, then Drawing the answer.
    const key = `aside:${++this.askSeq}`;
    let waiting = true;
    const think = () => {
      if (!waiting || this.aside !== tr) return;
      const text = src.started ? 'Drawing the answer' : 'Thinking';
      this.set({ thinking: { text, key: `${key}:${text}`, low: true, slow: 'Still thinking, your connection seems slow' } });
    };
    const stopThink = () => { if (waiting) { waiting = false; offS(); if (this.view.thinking?.key.startsWith(key)) this.set({ thinking: null }); } };
    const offS = src.on(() => { if (src.segs.length || src.error) stopThink(); else think(); });
    const st = this.currentStep();
    this.b.openPanel(this.b.panelFor(ref, st?.panel ?? 288));
    this.asideResume = resumeAfter;
    this.set({ asideLabel: label, caption: '', captionAside: true });
    const done = () => {
      stopThink();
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
        stopThink();
        if (c === '401') this.o.onNeed?.('auth', m);
        else if (c === '402') this.o.onNeed?.('credits', m);
        if (question && (c === 'offline' || (c === 'net' && typeof navigator !== 'undefined' && !navigator.onLine))) {
          // close the aside without resuming, then wait for the connection and ask again
          this.aside = null; this.b.closePanel(); this.set({ asideLabel: null });
          this.queueOffline(question, resumeAfter);
          return;
        }
        if (question && c !== '401' && c !== '402') {
          this.aside = null; this.b.closePanel();
          this.asideResume = resumeAfter;
          this.set({ asideLabel: null, caption: '', card: { kind: 'askfail', question, message: m, code: c } });
          this.refresh();
          return;
        }
        this.set({ caption: m, captionAside: true });
        setTimeout(done, 2200);
      },
    });
    this.aside = tr;
    tr.start();
    if (waiting && !src.segs.length) think();
    this.refresh();
  }

  /** Offline when asking: hold the question and send it as soon as the connection is back. */
  private queueOffline(q: string, resume: boolean) {
    this.pendingAsk = { q, resume };
    this.set({ caption: '', thinking: { text: "You're offline. I'll ask as soon as you're back", key: 'offline', low: true, slow: '' } });
    if (this.onlineOff) return;
    const h = () => {
      this.onlineOff?.(); this.onlineOff = null;
      const p = this.pendingAsk; this.pendingAsk = null;
      if (this.view.thinking?.key === 'offline') this.set({ thinking: null });
      if (p && !this.destroyed) { this.holdWasPlaying = p.resume; this.ask(p.q); }
    };
    window.addEventListener('online', h);
    this.onlineOff = () => window.removeEventListener('online', h);
  }

  /** "Couldn't get an answer" card: Ask again. */
  retryAsk() {
    const c = this.view.card;
    if (!c || c.kind !== 'askfail') return;
    this.set({ card: null });
    this.holdWasPlaying = this.asideResume;
    this.ask(c.question);
  }
  /** "Couldn't get an answer" card: Back to lesson. */
  dismissAsk() {
    if (this.view.card?.kind !== 'askfail') return;
    this.set({ card: null });
    if (this.asideResume && this.main && !this.main.done) this.main.resume();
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
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { this.main?.pause(); this.refresh(); this.queueOffline(question, resume); return; }
    const said = st.segs.slice(0, (this.main?.i ?? 0) + 1).map((s) => s.say);
    const segs = this.src.ask(st, question, { lessonTitle: this.view.title, stepTitle: st.title, said, board: this.b.summary(this.allRefs()) });
    this.runAside(segs, `“${question}”`, undefined, resume, question);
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
    this.onlineOff?.(); this.onlineOff = null;
    this.stopTracks();
    this.stepOff?.();
    this.waitOff?.();
    this.listeners.clear();
  }
}
