import { z } from 'zod';
import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { parseBody } from '@/lib/server/schemas';
import { newsPhotos, swapNewsPhoto } from '@/lib/server/news-photos';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** Owner: the 20 message photos (missing ones are looked up now). */
export async function GET() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const photos = await newsPhotos(true);
  if (!photos.length) return fail(500, 'Run the 0015 migration first.');
  return json({ photos });
}

const Body = z.object({ slot: z.number().int().min(0).max(19), query: z.string().trim().min(2).max(80) });

/** Owner: swap one photo by searching for something else. */
export async function POST(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  const p = await swapNewsPhoto(b.slot, b.query);
  if (!p) return fail(404, 'No good photo for that. Try other words.');
  return json({ photo: p });
}
