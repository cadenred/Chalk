import { DEMO, DEMO_ID } from '@/lib/demo';
import { fail, json } from '@/lib/server/http';
import { mode } from '@/lib/server/env';
import { store } from '@/lib/server/store';
import { currentUser } from '@/lib/server/supabase';
import type { LessonMeta } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (id === DEMO_ID) {
    const meta: LessonMeta = { id, title: DEMO.outline.title, query: "Teach me Thevenin's theorem", subject: DEMO.outline.subject, status: 'complete', outline: DEMO.outline, stepCount: DEMO.steps.length, demo: true };
    return json(meta);
  }
  try {
    return await load(id);
  } catch (e) {
    console.error('[chalk] lesson meta', e);
    return fail(500, `Server error while opening the lesson: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300));
  }
}

async function load(id: string) {
  const l = await store.getLesson(id);
  if (!l) return fail(404, 'Lesson not found.');
  const user = await currentUser();
  const isOwner = mode !== 'full' || (!!user && user.id === l.created_by);
  if (l.status !== 'complete' && !isOwner) return fail(404, 'This lesson is still being written.');
  store.addPlay(l.id).catch(() => {});
  const meta: LessonMeta = {
    id: l.id, slug: l.slug ?? undefined, title: l.title || l.query, query: l.query, subject: l.subject ?? undefined, status: l.status,
    outline: l.outline, stepCount: l.step_count ?? 0, durationS: l.duration_s ?? undefined, createdAt: l.created_at, isOwner,
  };
  return json(meta);
}
