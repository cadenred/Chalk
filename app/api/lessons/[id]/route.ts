import { staticLesson } from '@/lib/demo';
import { fail, json } from '@/lib/server/http';
import { mode } from '@/lib/server/env';
import { store } from '@/lib/server/store';
import { currentUser } from '@/lib/server/supabase';
import type { LessonMeta } from '@/lib/types';
import { isSolve, plainQuery } from '@/lib/solve';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const st = staticLesson(id);
  if (st) {
    const meta: LessonMeta = { id, title: st.outline.title, query: st.query, subject: st.outline.subject, status: 'complete', outline: st.outline, stepCount: st.steps.length, demo: true };
    return json(meta);
  }
  try {
    return await load(id);
  } catch (e) {
    console.error('[chalk] lesson meta', e);
    return fail(500, 'The server had a problem opening this lesson. Try again.');
  }
}

async function load(id: string) {
  const l = await store.getLesson(id);
  if (!l) return fail(404, 'Lesson not found.');
  const user = await currentUser({ guests: true });
  const isOwner = mode !== 'full' || (!!user && user.id === l.created_by);
  // app owners can open any lesson (failed, unfinished, hidden) from Admin to check it
  if (l.status !== 'complete' && !isOwner && !user?.owner) return fail(404, 'This lesson is still being written.');
  if (l.hidden && !isOwner && !user?.owner) return fail(404, 'Lesson not found.');
  // plays count real viewers: not the app owner, not the creator watching their own lesson being written
  if (!user?.owner && !(isOwner && l.status !== 'complete')) store.addPlay(l.id).catch(() => {});
  const meta: LessonMeta = {
    id: l.id, slug: l.slug ?? undefined, title: l.title || plainQuery(l.query).slice(0, 80), query: plainQuery(l.query).slice(0, 300), subject: l.subject ?? undefined, status: l.status,
    outline: l.outline, stepCount: l.step_count ?? 0, durationS: l.duration_s ?? undefined, createdAt: l.created_at, isOwner, hidden: !!l.hidden, hiddenReason: l.hidden_reason ?? undefined, solve: isSolve(l.query) || undefined,
  };
  return json(meta);
}
