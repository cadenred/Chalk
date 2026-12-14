import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { newsImages } from '@/lib/server/news-photos';

export const dynamic = 'force-dynamic';

const TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX = 5 * 1024 * 1024;

/** Owner: every picture a message can use (built-in set, then uploads). */
export async function GET() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  return json({ images: await newsImages() });
}

/** Owner: upload a picture (JPEG, PNG or WebP, up to 5 MB). Kept for reuse. */
export async function POST(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return fail(400, 'Choose a picture first.');
  const ext = TYPES[file.type];
  if (!ext) return fail(400, 'Use a JPEG, PNG or WebP picture.');
  if (file.size > MAX) return fail(400, 'That picture is over 5 MB. Try a smaller one.');
  const bytes = Buffer.from(await file.arrayBuffer());
  // check the file really is that kind of picture (first bytes), not just its label
  const sig = bytes.subarray(0, 12);
  const real = ext === 'jpg' ? sig[0] === 0xff && sig[1] === 0xd8 : ext === 'png' ? sig.subarray(1, 4).toString() === 'PNG' : sig.subarray(0, 4).toString() === 'RIFF' && sig.subarray(8, 12).toString() === 'WEBP';
  if (!real) return fail(400, 'That file isn’t a real picture.');
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const db = admin();
  const { error } = await db.storage.from('news-images').upload(path, bytes, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) return fail(500, `Could not upload: ${error.message}. Did you run the 0016 migration?`);
  const url = db.storage.from('news-images').getPublicUrl(path).data.publicUrl;
  const { data, error: e2 } = await db.from('news_images').insert({ url, path }).select('id').single();
  if (e2) return fail(500, `Uploaded, but couldn’t save it: ${e2.message}`);
  return json({ image: { id: data.id, url, builtin: false } });
}

/** Owner: delete an uploaded picture (built-in ones stay). */
export async function DELETE(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return fail(400, 'Bad id.');
  const db = admin();
  const { data } = await db.from('news_images').select('path').eq('id', id).maybeSingle();
  if (data?.path) await db.storage.from('news-images').remove([data.path as string]).then(() => undefined, () => undefined);
  await db.from('news_images').delete().eq('id', id);
  return json({ ok: true });
}
