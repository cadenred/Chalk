import { createHash } from 'crypto';
import { env } from '@/lib/server/env';
import { fail, json, readJson, str } from '@/lib/server/http';
import { store } from '@/lib/server/store';
import { synthesize } from '@/lib/server/voice';

export const dynamic = 'force-dynamic';

/** Voice one sentence on demand (used by the bundled demo). Results are cached, so each sentence is paid for once. */
export async function POST(req: Request) {
  if (!env.googleKey) return fail(503, 'No voice key.', 'no_tts');
  const body = await readJson(req);
  const text = str(body?.text, 600);
  if (!text) return fail(400, 'No text.');
  const marks = (Array.isArray(body?.marks) ? body!.marks : []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < 200).slice(0, 40);
  const key = createHash('sha1').update(`${env.ttsVoice}|${text}|${marks.join(',')}`).digest('hex');
  const hit = await store.getAside('tts', 0, 'tts', key).catch(() => null);
  if (hit?.[0]?.audio) return json(hit[0].audio);
  const r = await synthesize(text, marks);
  if (!r) return fail(502, 'Voice failed.');
  let src: string;
  try { src = await store.saveAudio(`tts/${key}.mp3`, r.audio); }
  catch { src = `data:audio/mpeg;base64,${r.audio.toString('base64')}`; }
  const audio = { src, marks: r.marks };
  if (!src.startsWith('data:')) await store.saveAside('tts', 0, 'tts', key, [{ say: text, do: [], audio }]).catch(() => {});
  return json(audio);
}
