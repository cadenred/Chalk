/* Reads NDJSON lesson lines from a fetch response as they arrive. */
import type { Line, Outline, Seg, Step } from '../types';

export async function* readLines(res: Response): AsyncGenerator<Line> {
  if (!res.body) return;
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buf += dec.decode(value, { stream: true });
    let i: number;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { yield JSON.parse(line) as Line; } catch { /* skip partial or bad line */ }
    }
    if (done) break;
  }
  const rest = buf.trim();
  if (rest) { try { yield JSON.parse(rest) as Line; } catch { /* ignore */ } }
}

/** A step that fills in while it streams. */
export class LiveStep {
  step: Step;
  complete = false;
  error: string | null = null;
  errorCode: string | null = null;
  /** Latest writer stage (see Line 'stage'), for the waiting bubble. */
  stage: string | null = null;
  /** While set, an error before anything arrived is held here instead of shown (the source will retry). */
  quiet = false;
  held: { message: string; code: string } | null = null;
  private listeners = new Set<() => void>();
  constructor(index: number) {
    this.step = { index, chapter: 0, title: '', clear: index === 0, elements: [], segs: [], refs: {} };
  }
  /** Empty it for a fresh attempt (listeners stay attached). */
  reset() {
    this.step = { index: this.step.index, chapter: 0, title: '', clear: this.step.index === 0, elements: [], segs: [], refs: {} };
    this.complete = false; this.error = null; this.errorCode = null; this.stage = null; this.held = null;
  }
  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => f()); }
  static from(step: Step) { const s = new LiveStep(step.index); s.step = step; s.complete = true; return s; }
}

const FINAL = ['timeout', '401', '402', '404', '410', 'failed', 'refused', 'unfinished', 'busy', 'busy_upgrade', 'busy_guest', 'guest_limit', 'daily'];
function setErr(live: LiveStep, message: string, code: string) {
  if (live.quiet && !live.step.segs.length && !FINAL.includes(code)) { live.held = { message, code }; return; }
  live.error = message; live.errorCode = code;
}

export interface StreamHandlers {
  onOutline?: (o: Outline) => void;
}

const STALL_MS = 75_000;

/** Fetch a step stream into a LiveStep. Resolves when the stream ends. */
export async function streamStep(url: string, live: LiveStep, h: StreamHandlers = {}, init?: RequestInit) {
  // Give up after 75 seconds of silence (the server stops waiting on the AI after about 45), so a stalled
  // step ends in the Retry card instead of a bubble that never goes away.
  const stall = new AbortController();
  let timer = setTimeout(() => stall.abort(), STALL_MS);
  const bump = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), STALL_MS); };
  try {
    const res = await fetch(url, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, stall.signal]) : stall.signal });
    bump();
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      let code: string | undefined;
      try { const j = await res.json(); msg = j.error || msg; code = j.code; } catch { /* not json */ }
      setErr(live, msg, code ?? String(res.status)); live.emit();
      return;
    }
    for await (const l of readLines(res)) { bump(); applyLine(live, l, h); }
    if (!live.complete && !live.error && !live.held) setErr(live, 'The connection dropped partway through.', 'cut');
  } catch (e) {
    if (stall.signal.aborted && !init?.signal?.aborted) setErr(live, 'This is taking too long.', 'timeout');
    else setErr(live, e instanceof Error && e.message !== 'Failed to fetch' ? e.message : "Couldn't reach the server.", 'network');
  } finally { clearTimeout(timer); }
  live.emit();
}

export function applyLine(live: LiveStep, l: Line, h: StreamHandlers = {}) {
  const s = live.step;
  switch (l.type) {
    case 'outline': h.onOutline?.(l); break;
    case 'step': s.chapter = l.chapter; s.title = l.title; s.clear = l.clear; s.panel = l.panel; break;
    case 'el': s.elements.push(l.el); break;
    case 'refs': Object.assign(s.refs, l.refs); break;
    case 'seg': s.segs.push({ say: l.say, do: l.do || [], audio: l.audio } as Seg); break;
    case 'recap': s.recap = l.items; break;
    case 'end': live.complete = true; break;
    case 'stage': live.stage = l.stage; break;
    case 'error': setErr(live, l.message, l.code ?? 'gen'); break;
  }
  live.emit();
}

/** Aside streams (questions, Simpler, taps): a list of segments that grows. */
export class LiveSegs {
  segs: Seg[] = [];
  complete = false;
  /** The server answered and is writing (headers arrived). */
  started = false;
  error: string | null = null;
  errorCode: string | null = null;
  private listeners = new Set<() => void>();
  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => f()); }
  static of(segs: Seg[]) { const s = new LiveSegs(); s.segs = segs; s.complete = true; return s; }
}

export async function streamSegs(url: string, body: unknown, out: LiveSegs) {
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      let code: string | undefined;
      try { const j = await res.json(); msg = j.error || msg; code = j.code; } catch { /* ignore */ }
      out.error = msg; out.errorCode = code ?? String(res.status); out.emit(); return;
    }
    out.started = true; out.emit();
    for await (const l of readLines(res)) {
      if (l.type === 'seg') out.segs.push({ say: l.say, do: l.do || [], audio: l.audio });
      else if (l.type === 'end') out.complete = true;
      else if (l.type === 'error') { out.error = l.message; out.errorCode = l.code ?? 'gen'; }
      out.emit();
    }
  } catch (e) {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    out.error = offline ? "You're offline." : 'The connection dropped.';
    out.errorCode = offline ? 'offline' : 'net';
    void e;
  }
  out.complete = true;
  out.emit();
}
