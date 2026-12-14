/** Quiet watch signals for one lesson, sent in small batches. Never blocks the lesson; failures are dropped. */
export type TrackKind = 'step' | 'complete' | 'simpler' | 'ask' | 'explain' | 'replay' | 'seek' | 'fail';

export class Tracker {
  private q: { k: TrackKind; s: number | null }[] = [];
  private seen = new Set<number>();
  private timer: number;
  private off = false;
  constructor(private lesson: string, private preview = false) {
    this.timer = window.setInterval(() => this.flush(), 15000);
    window.addEventListener('pagehide', this.bye);
    document.addEventListener('visibilitychange', this.vis);
  }
  private bye = () => this.flush(true);
  private vis = () => { if (document.hidden) this.flush(true); };
  push(k: TrackKind, s?: number | null) { if (!this.off) this.q.push({ k, s: s ?? null }); if (this.q.length >= 40) this.flush(); }
  /** A step was reached (each step counts once per watch). */
  step(s: number) { if (s >= 0 && !this.seen.has(s)) { this.seen.add(s); this.push('step', s); } }
  /** The lesson ended. Resolves to true when it's a good moment to ask for a rating. */
  async complete(): Promise<boolean> {
    this.push('complete');
    const r = await this.flush();
    return !!r?.rate;
  }
  async flush(beacon = false): Promise<{ rate?: boolean } | null> {
    if (!this.q.length) return null;
    const ev = this.q.splice(0, 60);
    const body = JSON.stringify({ lesson: this.lesson, ev, preview: this.preview || undefined });
    try {
      if (beacon && navigator.sendBeacon) { navigator.sendBeacon('/api/events', new Blob([body], { type: 'application/json' })); return null; }
      const r = await fetch('/api/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }
  destroy() {
    this.flush(true);
    this.off = true;
    clearInterval(this.timer);
    window.removeEventListener('pagehide', this.bye);
    document.removeEventListener('visibilitychange', this.vis);
  }
}

export async function sendFeedback(b: { kind: 'rating' | 'report' | 'help' | 'pass_lapse' | 'lesson_fail'; lesson?: string | null; step?: number | null; up?: boolean; reasons?: string[]; body?: string; dismissed?: boolean }): Promise<string | null> {
  try {
    const r = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) });
    if (r.ok) return null;
    const j = await r.json().catch(() => ({}));
    return j.error || 'Couldn’t send that. Try again in a moment.';
  } catch { return 'You’re offline. Try again when you’re connected.'; }
}
