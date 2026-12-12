import { env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { currentUser } from '@/lib/server/supabase';
import { transcribe } from '@/lib/server/voice';

export const dynamic = 'force-dynamic';

/** Push-to-talk audio (raw request body, WebM or Ogg Opus) to text. */
export async function POST(req: Request) {
  if (!env.googleKey) return fail(503, 'No speech key.', 'no_stt');
  if (mode === 'full' && !(await currentUser())) return fail(401, 'Sign in to ask questions.');
  const mime = req.headers.get('content-type') || 'audio/webm';
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length < 500) return json({ text: '' });
  if (buf.length > 1_500_000) return fail(413, 'That was too long. Keep questions under about a minute.');
  const text = await transcribe(buf, mime);
  if (text === null) return fail(502, "Couldn't hear that. Try again.");
  return json({ text });
}
