'use client';
/* Push-to-talk capture. Server speech-to-text (Google) when it's set up and the
 * browser records Opus; else the browser's own speech recognition; else null
 * (the UI then offers a text box). */

export interface Listening {
  /** Stop and get the words. Rejects with a short message on failure. */
  stop(): Promise<string>;
  cancel(): void;
  /** How loud it is right now, 0 to 1 (drives the waveform). */
  level(): number;
}

type SR = { start(): void; stop(): void; abort(): void; continuous: boolean; interimResults: boolean; lang: string; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };

function recognitionCtor(): (new () => SR) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function opusMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus']) if (MediaRecorder.isTypeSupported(m)) return m;
  return null;
}

export function canListen(serverStt: boolean) {
  // The mic only works on https or localhost.
  if (typeof window !== 'undefined' && window.isSecureContext === false) return false;
  return (serverStt && !!opusMime() && typeof navigator.mediaDevices?.getUserMedia === 'function') || !!recognitionCtor();
}

export function startListening(serverStt: boolean, onPartial: (t: string) => void): Listening | null {
  if (typeof window !== 'undefined' && window.isSecureContext === false) return null;
  const mime = opusMime();
  if (serverStt && mime && typeof navigator.mediaDevices?.getUserMedia === 'function') return recordToServer(mime);
  const Ctor = recognitionCtor();
  if (Ctor) return browserRecognition(Ctor, onPartial);
  return null;
}

function recordToServer(mime: string): Listening {
  const chunks: Blob[] = [];
  let rec: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let cancelled = false;
  let analyser: AnalyserNode | null = null;
  let ac: AudioContext | null = null;
  const buf = new Uint8Array(512);
  const ready = navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).then((s) => {
    stream = s;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) { ac = new AC(); analyser = ac.createAnalyser(); analyser.fftSize = 512; ac.createMediaStreamSource(s).connect(analyser); }
    } catch { /* no waveform, still records */ }
    if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
    rec = new MediaRecorder(s, { mimeType: mime, audioBitsPerSecond: 32000 });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.start(250);
  });
  const release = () => { stream?.getTracks().forEach((t) => t.stop()); try { ac?.close(); } catch { /* ignore */ } };
  return {
    level() {
      if (!analyser) return 0;
      analyser.getByteTimeDomainData(buf);
      let m = 0;
      for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i] - 128));
      return Math.min(1, m / 60);
    },
    async stop() {
      try { await ready; } catch { throw new Error('Microphone blocked. Allow it in your browser settings.'); }
      if (!rec) return '';
      const r = rec;
      await new Promise<void>((res) => { r.onstop = () => res(); r.stop(); });
      release();
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      if (blob.size < 800) return '';
      const res = await fetch('/api/stt', { method: 'POST', headers: { 'content-type': mime.split(';')[0] }, body: blob });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Couldn't hear that.");
      return (j.text as string) || '';
    },
    cancel() { cancelled = true; try { rec?.stop(); } catch { /* ignore */ } release(); },
  };
}

function browserRecognition(Ctor: new () => SR, onPartial: (t: string) => void): Listening {
  const r = new Ctor();
  r.lang = navigator.language || 'en-US';
  r.continuous = true;
  r.interimResults = true;
  let text = '';
  let err: string | null = null;
  let ended = false;
  let bump = 0; // the browser's recogniser gives no loudness, so words arriving make the wave move
  const endWaiters: (() => void)[] = [];
  r.onresult = (e) => {
    let s = '';
    for (let i = 0; i < e.results.length; i++) s += e.results[i][0].transcript;
    text = s.trim();
    bump = 1;
    onPartial(text);
  };
  r.onerror = (e) => { if (e.error !== 'aborted' && e.error !== 'no-speech') err = e.error === 'not-allowed' ? 'Microphone blocked. Allow it in your browser settings.' : "Couldn't hear that."; };
  r.onend = () => { ended = true; endWaiters.forEach((f) => f()); };
  try { r.start(); } catch { err = "Couldn't start the microphone."; }
  return {
    level() { bump = Math.max(0.12, bump * 0.9); return bump * (0.6 + Math.random() * 0.4); },
    async stop() {
      if (!ended) { try { r.stop(); } catch { /* ignore */ } await new Promise<void>((res) => { endWaiters.push(res); setTimeout(res, 2500); }); }
      if (err && !text) throw new Error(err);
      return text;
    },
    cancel() { try { r.abort(); } catch { /* ignore */ } },
  };
}
