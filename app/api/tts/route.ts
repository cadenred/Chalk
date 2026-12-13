import { createHash } from 'crypto';
import { DEMO, ABOUT } from '@/lib/demo';
import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { TtsBody, parseBody } from '@/lib/server/schemas';
import { store } from '@/lib/server/store';
import { currentUser } from '@/lib/server/supabase';
import { synthesize } from '@/lib/server/voice';

export const dynamic = 'force-dynamic';

// Sentences of the built-in lessons: anyone may have these voiced (they're cached after the first time).
const BUILT_IN = new Set<string>();
for (const l of [DEMO, ABOUT]) {
  for (const s of l.steps) [...s.segs, ...(s.simpler || [])].forEach((g) => BUILT_IN.add(g.say.trim()));
  Object.values(l.explain || {}).forEach((x) => BUILT_IN.add(x.say.trim()));
}

/** Voice one sentence on demand (the bundled lessons, and a fallback when a step's audio is missing). Each sentence is paid for once. */
export async function POST(req: Request) {
  if (!env.googleKey) return fail(503, 'Voice isn\u2019t available right now.', 'no_tts');
  const body = await parseBody(req, TtsBody, 'No text.');
  if (body instanceof Response) return body;
  const text = body.text;
  if (!text) return fail(400, 'No text.');
  // Anything else needs a signed-in person, so this can't be used as a free voice service.
  const user = mode === 'full' && !BUILT_IN.has(text) ? await currentUser({ guests: true }) : null;
  if (mode === 'full' && !BUILT_IN.has(text) && !user) return fail(401, 'Sign in to hear this.');
  const marks = body.marks;
  const key = createHash('sha1').update(`${env.ttsVoice}|${text}|${marks.join(',')}`).digest('hex');
  const hit = await store.getAside('tts', 0, 'tts', key).catch(() => null);
  if (hit?.[0]?.audio) return json(hit[0].audio);
  const limited = await rateLimit(req, 'tts', LIMITS.tts, user?.id);
  if (limited) return limited;
  const r = await synthesize(text, marks);
  if (!r) return fail(502, 'Voice failed.');
  let src: string;
  try { src = await store.saveAudio(`tts/${key}.mp3`, r.audio); }
  catch { src = `data:audio/mpeg;base64,${r.audio.toString('base64')}`; }
  const audio = { src, marks: r.marks };
  if (!src.startsWith('data:')) await store.saveAside('tts', 0, 'tts', key, [{ say: text, do: [], audio }]).catch(() => {});
  return json(audio);
}
