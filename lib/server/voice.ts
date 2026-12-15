import 'server-only';
/* Google Cloud Text-to-Speech (with SSML mark timepoints) and Speech-to-Text. */
import type { Seg, SegAudio } from '../types';
import { speakable } from '../player/voice';
import { env } from './env';
import { logUsage } from './usage';
import { als } from './usage-scope';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** SSML with a <mark name="wN"/> before word N for each N in `marks`. */
export function buildSsml(text: string, marks: number[]) {
  const want = new Set(marks.filter((n) => n > 0));
  const words = text.trim().split(/\s+/);
  const parts = words.map((w, i) => (want.has(i) ? `<mark name="w${i}"/>` : '') + esc(speakable(w)));
  return `<speak>${parts.join(' ')}</speak>`;
}

export async function synthesize(text: string, marks: number[]): Promise<{ audio: Buffer; marks: Record<string, number> } | null> {
  if (!env.googleKey) return null;
  const res = await fetch(`https://texttospeech.googleapis.com/v1beta1/text:synthesize?key=${encodeURIComponent(env.googleKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      input: { ssml: buildSsml(text, marks) },
      voice: { languageCode: env.ttsLang, name: env.ttsVoice },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 1.0 },
      enableTimePointing: ['SSML_MARK'],
    }),
  });
  if (!res.ok) {
    console.error('[chalk] TTS failed', res.status, (await res.text()).slice(0, 300));
    return null;
  }
  logUsage({ provider: 'google-tts', model: env.ttsVoice, ttsChars: text.length, kind: 'tts' });
  const j = (await res.json()) as { audioContent: string; timepoints?: { markName: string; timeSeconds: number }[] };
  const out: Record<string, number> = { 0: 0 };
  for (const t of j.timepoints || []) out[t.markName.replace(/^w/, '')] = t.timeSeconds;
  return { audio: Buffer.from(j.audioContent, 'base64'), marks: out };
}

/** Voice a segment. `save` stores the MP3 and returns a URL; without it the audio is inlined as a data URI. */
export async function voiceSeg(seg: Seg, save?: (bytes: Buffer) => Promise<string>): Promise<SegAudio | undefined> {
  if (als.getStore()?.skipVoice) return undefined;
  const marks = [...new Set(seg.do.map((c) => c.at))];
  try {
    const r = await synthesize(seg.say, marks);
    if (!r) return undefined;
    const src = save ? await save(r.audio) : `data:audio/mpeg;base64,${r.audio.toString('base64')}`;
    return { src, marks: r.marks };
  } catch (e) {
    console.error('[chalk] voiceSeg', e);
    return undefined;
  }
}

/** Speech-to-text for push-to-talk clips (WebM/Opus from Chrome, Ogg/Opus from Firefox). */
export async function transcribe(audio: Buffer, mime: string): Promise<string | null> {
  if (!env.googleKey) return null;
  const encoding = /ogg/.test(mime) ? 'OGG_OPUS' : 'WEBM_OPUS';
  const res = await fetch(`https://speech.googleapis.com/v1/speech:recognize?key=${encodeURIComponent(env.googleKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      config: { encoding, sampleRateHertz: 48000, languageCode: env.sttLang, enableAutomaticPunctuation: true },
      audio: { content: audio.toString('base64') },
    }),
  });
  if (!res.ok) {
    console.error('[chalk] STT failed', res.status, (await res.text()).slice(0, 300));
    return null;
  }
  const j = (await res.json()) as { results?: { alternatives?: { transcript?: string }[] }[] };
  return (j.results || []).map((r) => r.alternatives?.[0]?.transcript || '').join(' ').trim() || '';
}
