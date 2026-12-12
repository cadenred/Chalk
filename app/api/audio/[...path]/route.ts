import { promises as fs } from 'fs';
import path from 'path';
import { AUDIO_DIR } from '@/lib/server/store';

export const dynamic = 'force-dynamic';

/** Local mode only: serves narration saved under .chalk-data/audio. */
export async function GET(_req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: parts } = await params;
  const file = path.resolve(AUDIO_DIR, ...parts);
  if (!file.startsWith(path.resolve(AUDIO_DIR) + path.sep)) return new Response('Not found', { status: 404 });
  try {
    const buf = await fs.readFile(file);
    return new Response(new Uint8Array(buf), { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
