import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** Owner: delete a lesson for good, with its steps, cached asides, questions, progress and stored audio. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'Built-in lessons cannot be deleted.');
  const db = admin();
  const { data: l } = await db.from('lessons').select('id').eq('id', id).maybeSingle();
  if (!l) return fail(404, 'Lesson not found.');
  // audio lives under "<lesson id>/" in the lesson-audio bucket
  const bucket = db.storage.from('lesson-audio');
  for (let i = 0; i < 20; i++) {
    const { data: files } = await bucket.list(id, { limit: 1000 });
    if (!files?.length) break;
    await bucket.remove(files.map((f) => `${id}/${f.name}`));
    if (files.length < 1000) break;
  }
  await Promise.all([
    db.from('asides').delete().eq('lesson_id', id),
    db.from('questions').delete().eq('lesson_id', id),
    db.from('progress').delete().eq('lesson_id', id),
  ]);
  const { error } = await db.from('lessons').delete().eq('id', id); // steps go with it (on delete cascade)
  if (error) return fail(500, `Could not delete: ${error.message}`);
  return json({ ok: true });
}

/** Owner: hide a lesson from the public library and search (or show it again). The creator can still watch it. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, 'Built-in lessons cannot be hidden.');
  const b = (await req.json().catch(() => null)) as { hidden?: unknown } | null;
  if (typeof b?.hidden !== 'boolean') return fail(400, 'Say hidden: true or false.');
  const { error } = await admin().from('lessons').update({ hidden: b.hidden, hidden_reason: b.hidden ? 'admin' : null }).eq('id', id);
  if (error) return fail(500, `Could not change it: ${error.message}. Did you run migration 0008?`);
  return json({ ok: true });
}
