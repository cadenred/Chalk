import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { currentUser } from '@/lib/server/supabase';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { transcribe } from '@/lib/server/voice';

export const dynamic = 'force-dynamic';

/** Push-to-talk audio (raw request body, WebM or Ogg Opus) to text. */
export async function POST(req: Request) {
  if (!env.googleKey) return fail(503, 'Voice input isn\u2019t available right now. Type instead.', 'no_stt');
  const user = mode === 'full' ? await currentUser({ guests: true }) : null;
  if (mode === 'full' && !user) return fail(401, 'Sign in to ask questions.');
  const limited = await rateLimit(req, 'stt', LIMITS.stt, user?.id);
  if (limited) return limited;
  const mime = (req.headers.get('content-type') || 'audio/webm').split(';')[0].trim().toLowerCase();
  if (!/^audio\/(webm|ogg|mp4|mpeg|wav|x-wav)$/.test(mime)) return fail(415, 'That audio format is not supported.');
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 1_500_000) return fail(413, 'That was too long. Keep questions under about a minute.');
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length < 500) return json({ text: '' });
  if (buf.length > 1_500_000) return fail(413, 'That was too long. Keep questions under about a minute.');
  const text = await transcribe(buf, mime);
  if (text === null) return fail(502, "Couldn't hear that. Try again.");
  return json({ text });
}
