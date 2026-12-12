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
  private listeners = new Set<() => void>();
  constructor(index: number) {
    this.step = { index, chapter: 0, title: '', clear: index === 0, elements: [], segs: [], refs: {} };
  }
  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { this.listeners.forEach((f) => f()); }
  static from(step: Step) { const s = new LiveStep(step.index); s.step = step; s.complete = true; return s; }
}

export interface StreamHandlers {
  onOutline?: (o: Outline) => void;
}

/** Fetch a step stream into a LiveStep. Resolves when the stream ends. */
export async function streamStep(url: string, live: LiveStep, h: StreamHandlers = {}, init?: RequestInit) {
  try {
    const res = await fetch(url, init);
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      let code: string | undefined;
      try { const j = await res.json(); msg = j.error || msg; code = j.code; } catch { /* not json */ }
      live.error = msg; live.errorCode = code ?? String(res.status); live.emit();
      return;
    }
    for await (const l of readLines(res)) applyLine(live, l, h);
    if (!live.complete && !live.error) { live.error = 'The step stopped early.'; live.errorCode = 'cut'; }
  } catch (e) {
    live.error = e instanceof Error ? e.message : 'Network error';
    live.errorCode = 'network';
  }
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
    case 'error': live.error = l.message; live.errorCode = l.code ?? 'gen'; break;
  }
  live.emit();
}

/** Aside streams (questions, Simpler, taps): a list of segments that grows. */
export class LiveSegs {
  segs: Seg[] = [];
  complete = false;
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
    for await (const l of readLines(res)) {
      if (l.type === 'seg') out.segs.push({ say: l.say, do: l.do || [], audio: l.audio });
      else if (l.type === 'end') out.complete = true;
      else if (l.type === 'error') { out.error = l.message; out.errorCode = l.code ?? 'gen'; }
      out.emit();
    }
  } catch (e) {
    out.error = e instanceof Error ? e.message : 'Network error';
  }
  out.complete = true;
  out.emit();
}
