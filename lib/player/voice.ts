/* Plays one narrated segment and fires its board commands on the voice clock.
 *
 * Clock sources, best first:
 *  1. Recorded audio (Google TTS) with SSML mark timepoints: commands fire at
 *     audio.currentTime >= mark time. This is the normal path.
 *  2. Browser speech synthesis, using word boundary events when the voice
 *     reports them, else an estimate from words per second.
 *  3. Silent (muted or no voice): the estimate alone; captions keep going.
 */
import type { Cmd, Seg, SegAudio } from '../types';

const WPS = 2.6; // spoken words per second, for estimates
export const wordsOf = (s: string) => s.trim().split(/\s+/).filter(Boolean);
export const estSeconds = (s: string) => wordsOf(s).length / WPS + 0.3;

/** Make symbols speakable for browser voices (server TTS gets the same text). */
export function speakable(s: string) {
  return s
    .replace(/\bV_?th\b/gi, 'V T H')
    .replace(/\bR_?th\b/gi, 'R T H')
    .replace(/\bR_?L\b/g, 'R L')
    .replace(/Ω/g, ' ohms')
    .replace(/(\d)\s*V\b/g, '$1 volts')
    .replace(/_/g, ' ');
}

/* ---------- on-demand server TTS (for static lessons and fallbacks) ---------- */
const ttsCache = new Map<string, Promise<SegAudio | null>>();
let ttsEnabled = false;
export function setServerTts(on: boolean) { ttsEnabled = on; }
export function fetchTts(seg: Seg): Promise<SegAudio | null> {
  if (!ttsEnabled) return Promise.resolve(null);
  const marks = [...new Set(seg.do.map((c) => c.at).filter((n) => n > 0))];
  const key = seg.say + '|' + marks.join(',');
  let p = ttsCache.get(key);
  if (!p) {
    p = fetch('/api/tts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: seg.say, marks }) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    ttsCache.set(key, p);
  }
  return p;
}

/* ---------- browser speech ---------- */
let voice: SpeechSynthesisVoice | null = null;
const hasSpeech = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
export function initSpeech() {
  if (!hasSpeech()) return;
  const pick = () => {
    const v = speechSynthesis.getVoices();
    voice = v.find((x) => /^en-GB/i.test(x.lang) && /google|natural/i.test(x.name)) || v.find((x) => /^en/i.test(x.lang) && x.localService) || v.find((x) => /^en/i.test(x.lang)) || null;
  };
  pick();
  speechSynthesis.onvoiceschanged = pick;
}
/* One shared audio element, unlocked by a user gesture, so iOS keeps playing
 * later segments that start without a tap. */
let shared: HTMLAudioElement | null = null;
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
export function sharedAudio() {
  if (!shared) { shared = new Audio(); shared.preload = 'auto'; }
  return shared;
}
/** Call from a user gesture so iOS lets later speech and audio play. */
export function unlockAudio() {
  if (hasSpeech()) { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); }
  const a = sharedAudio();
  if (!a.src) { a.src = SILENT; a.play().catch(() => {}); }
}
export function hushSpeech() { if (hasSpeech()) speechSynthesis.cancel(); }

/* ---------- one segment ---------- */
/** Expected length of a segment in seconds (for progress and seeking). */
export function segDuration(seg: Seg) {
  if (seg.audio?.duration) return seg.audio.duration;
  const words = wordsOf(seg.say).length;
  const last = seg.do.reduce((m, c) => Math.max(m, c.at), 0);
  return Math.max(words / WPS + 0.3, last / WPS + 0.9, 1.2);
}

export interface SegRunOpts {
  seg: Seg;
  muted: () => boolean;
  /** instant = the command belongs before the start point and should appear without animation. */
  onCmd: (c: Cmd, instant?: boolean) => void;
  /** Start this many seconds into the segment. */
  startAt?: number;
  onEnd: () => void;
  /** Called with 0..1 as the segment plays. */
  onProgress?: (f: number) => void;
}

type Mode = 'audio' | 'speech' | 'silent';

export class SegRun {
  private o: SegRunOpts;
  private words: string[];
  private cmds: { c: Cmd; fired: boolean }[];
  private mode: Mode = 'silent';
  private audio: HTMLAudioElement | null = null;
  private marks: Record<string, number> = {};
  private t0 = 0; // performance.now() at clock start, minus elapsed before pause
  private pausedAt = 0;
  private paused = false;
  private stopped = false;
  private voiceDone = false;
  private boundaryWord = -1;
  private boundarySeen = false;
  private speakFromWord = 0;
  private tick = 0;
  private started = false;
  private audioSrc = '';
  private audioPos = 0;

  constructor(o: SegRunOpts) {
    this.o = o;
    this.words = wordsOf(o.seg.say);
    this.cmds = [...o.seg.do].sort((a, b) => a.at - b.at).map((c) => ({ c, fired: false }));
  }

  get isPaused() { return this.paused; }

  async start() {
    this.started = true;
    let audio = this.o.seg.audio;
    if (!audio && !this.o.muted()) audio = (await Promise.race([fetchTts(this.o.seg), new Promise<null>((r) => setTimeout(() => r(null), 2500))])) || undefined;
    if (this.stopped) return;
    const off = Math.max(0, this.o.startAt || 0);
    if (audio && !this.o.muted()) this.startAudio(audio, off);
    else if (!this.o.muted() && hasSpeech()) this.startSpeech(Math.min(this.words.length, Math.floor(off * WPS)));
    else this.startSilent();
    this.t0 = performance.now() - off * 1000;
    if (off > 0) {
      // everything before the start point appears at once
      for (const x of this.cmds) if (this.cmdTime(x.c.at) <= off) { x.fired = true; this.o.onCmd(x.c, true); }
      if (this.mode === 'speech') this.boundaryWord = this.speakFromWord - 1;
    }
    this.tick = window.setInterval(() => this.check(), 40);
    this.check();
  }

  private startAudio(a: SegAudio, off = 0) {
    this.mode = 'audio';
    this.marks = a.marks || {};
    const el = sharedAudio();
    el.onended = null;
    el.onerror = null;
    el.pause();
    el.src = a.src;
    el.currentTime = 0;
    if (off > 0) el.addEventListener('loadedmetadata', () => { el.currentTime = off; }, { once: true });
    el.muted = false;
    this.audioSrc = el.src;
    this.audio = el;
    el.onended = () => { if (this.audio === el && el.src === this.audioSrc) { this.voiceDone = true; this.check(); } };
    el.onerror = () => { if (!this.voiceDone) { this.audio = null; this.mode = 'silent'; } };
    el.play().catch(() => {
      // autoplay blocked or decode failure: fall back to speech
      this.audio = null;
      if (hasSpeech()) this.startSpeech(0); else this.startSilent();
    });
  }

  private startSpeech(fromWord: number) {
    this.mode = 'speech';
    this.speakFromWord = fromWord;
    const text = this.words.slice(fromWord).join(' ');
    if (!text) { this.voiceDone = true; return; }
    const u = new SpeechSynthesisUtterance(speakable(text));
    if (voice) u.voice = voice;
    u.rate = 1;
    // map boundary charIndex back to a word index in the original text
    const starts: number[] = [];
    let pos = 0;
    for (const w of this.words.slice(fromWord)) { starts.push(pos); pos += w.length + 1; }
    u.onboundary = (ev) => {
      if (ev.name && ev.name !== 'word') return;
      this.boundarySeen = true;
      // speakable() can change lengths; approximate by proportion
      const frac = ev.charIndex / Math.max(1, speakable(text).length);
      const k = Math.floor(frac * starts.length);
      this.boundaryWord = Math.max(this.boundaryWord, fromWord + k);
    };
    const done = () => { if (!this.paused && !this.stopped) { this.voiceDone = true; this.check(); } };
    u.onend = done;
    u.onerror = done;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }

  private startSilent() {
    this.mode = 'silent';
  }

  /** Seconds into this segment. */
  get time() { return this.started ? this.elapsed() : this.o.startAt || 0; }

  private elapsed() {
    if (this.mode === 'audio' && this.audio) return this.paused ? this.audioPos : this.audio.currentTime;
    return ((this.paused ? this.pausedAt : performance.now()) - this.t0) / 1000;
  }

  private cmdTime(at: number) {
    if (this.mode === 'audio') {
      if (this.marks[at] != null) return this.marks[at];
      const dur = this.audio?.duration;
      if (dur && isFinite(dur)) return (at / Math.max(1, this.words.length)) * dur;
    }
    return at / WPS;
  }

  private estEnd() {
    const last = this.cmds.reduce((m, x) => Math.max(m, this.cmdTime(x.c.at)), 0);
    return Math.max(estSeconds(this.o.seg.say), last + 0.9, 1.2);
  }

  private check() {
    if (this.stopped || this.paused || !this.started) return;
    const t = this.elapsed();
    for (const x of this.cmds) {
      if (x.fired) continue;
      let due: boolean;
      if (this.mode === 'speech') {
        const est = this.cmdTime(x.c.at);
        due = x.c.at <= this.boundaryWord || (!this.boundarySeen && t >= est) || t >= est * 1.8 + 0.5 || (this.voiceDone && t >= Math.min(est, t));
      } else due = t >= this.cmdTime(x.c.at);
      if (due) { x.fired = true; this.o.onCmd(x.c); }
    }
    const end = this.mode === 'audio' ? (this.audio?.duration && isFinite(this.audio.duration) ? this.audio.duration : this.estEnd()) : this.estEnd();
    this.o.onProgress?.(Math.min(1, t / end));
    const minEnd = this.cmds.length ? this.cmdTime(this.cmds[this.cmds.length - 1].c.at) + 0.9 : 0;
    const voiceOver = this.mode === 'silent' ? t >= this.estEnd() : this.voiceDone || t > this.estEnd() * 2.2 + 3;
    if (voiceOver && t >= minEnd && this.cmds.every((x) => x.fired)) {
      this.finish();
    }
  }

  private finish() {
    if (this.stopped) return;
    this.stopped = true;
    clearInterval(this.tick);
    this.o.onEnd();
  }

  pause() {
    if (this.paused || this.stopped) return;
    this.paused = true;
    this.pausedAt = performance.now();
    if (this.mode === 'audio' && this.audio) { this.audioPos = this.audio.currentTime; this.audio.pause(); }
    if (this.mode === 'speech') speechSynthesis.cancel();
  }

  resume() {
    if (!this.paused || this.stopped) return;
    this.paused = false;
    this.t0 += performance.now() - this.pausedAt;
    if (this.mode === 'audio' && this.audio) {
      const el = this.audio;
      if (el.src !== this.audioSrc) {
        // an aside used the shared element meanwhile: restore our clip and position
        el.src = this.audioSrc;
        el.onended = () => { if (el.src === this.audioSrc) { this.voiceDone = true; this.check(); } };
        el.addEventListener('loadedmetadata', () => { el.currentTime = this.audioPos; }, { once: true });
      }
      el.play().catch(() => {});
    }
    else if (this.mode === 'speech' && !this.voiceDone) {
      if (this.o.muted()) this.mode = 'silent';
      else this.startSpeech(Math.max(this.speakFromWord, this.boundaryWord));
    }
  }

  setMuted(m: boolean) {
    if (this.mode === 'audio' && this.audio) this.audio.muted = m;
    else if (this.mode === 'speech' && m) { speechSynthesis.cancel(); this.mode = 'silent'; }
  }

  stop() {
    this.stopped = true;
    clearInterval(this.tick);
    if (this.audio && this.audio.src === this.audioSrc) { this.audio.pause(); this.audio.onended = null; }
    if (this.mode === 'speech') speechSynthesis.cancel();
  }
}
