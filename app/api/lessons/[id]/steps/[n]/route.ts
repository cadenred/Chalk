import { staticLesson } from '@/lib/demo';
import { usageScope } from '@/lib/server/usage';
import { mode } from '@/lib/server/env';
import { GenError, runStep } from '@/lib/server/generate';
import { LIBRARY_CACHE, fail, ndjson, stepLines } from '@/lib/server/http';
import { store, type LessonRow } from '@/lib/server/store';
import { admin, currentUser } from '@/lib/server/supabase';
import type { Line } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET a step as NDJSON. Stored steps replay instantly. A missing step of a
 * lesson that's still being written is generated now, streamed as it's written,
 * then saved, so the next viewer gets it from the library.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string; n: string }> }) {
  const { id } = await ctx.params;
  // AI and voice usage made while handling this request is logged against the lesson
  return usageScope({ kind: 'lesson', lessonId: id }, () => handle(req, ctx));
}

async function handle(req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const { id, n } = await params;
  const idx = parseInt(n, 10);
  if (!Number.isInteger(idx) || idx < 0 || idx > 20) return fail(400, 'Bad step.');

  const sl = staticLesson(id);
  if (sl) {
    const st = sl.steps[idx];
    if (!st) return fail(404, 'No such step.');
    return ndjson(async (emit) => {
      if (idx === 0) emit({ type: 'outline', ...sl.outline });
      stepLines(st).forEach(emit);
    }, undefined, LIBRARY_CACHE);
  }

  const lesson = await store.getLesson(id);
  if (!lesson) return fail(404, 'Lesson not found.');
  const user = await currentUser();
  const isOwner = mode !== 'full' || (!!user && user.id === lesson.created_by);
  if (lesson.status !== 'complete' && !isOwner) return fail(404, 'This lesson is still being written.');

  const total = lesson.step_count ?? (lesson.outline ? lesson.outline.chapters.reduce((t, c) => t + c.steps.length, 0) : null);
  if (total != null && idx >= total) return fail(404, 'No such step.');

  const sendStored = (emit: (l: Line) => void, data: NonNullable<Awaited<ReturnType<typeof store.getStep>>>['data'], ol = lesson.outline) => {
    if (idx === 0 && ol) emit({ type: 'outline', ...ol });
    if (data) stepLines(data).forEach(emit);
  };

  const existing = await store.getStep(lesson.id, idx);
  if (existing?.status === 'ready' && existing.data) return ndjson(async (emit) => sendStored(emit, existing.data), undefined, lesson.status === 'complete' ? LIBRARY_CACHE : undefined);
  if (!isOwner) return fail(404, 'This step is not ready yet.');
  if (lesson.status === 'failed') {
    // the owner can try again (step 1 failing marks the whole lesson failed and refunds it)
    if (idx !== 0) return fail(410, 'This lesson could not be written.', 'failed');
    await store.updateLesson(lesson.id, { status: 'generating' });
  }
  // steps are written in order: step n needs the outline from step 0
  if (idx > 0 && !lesson.outline) return fail(409, 'Step 1 is still being written.');

  const claim = await store.claimStep(lesson.id, idx);
  if (claim === 'ready') {
    const row = await store.getStep(lesson.id, idx);
    return ndjson(async (emit) => sendStored(emit, row?.data ?? null, (await store.getLesson(lesson.id))?.outline ?? lesson.outline));
  }
  if (claim === 'busy') {
    // another request is writing it (e.g. the prefetch); wait for it
    return ndjson(async (emit, signal) => {
      emit({ type: 'stage', stage: 'step' });
      for (let t = 0; t < 75 && !signal.aborted; t++) {
        await sleep(1500);
        const row = await store.getStep(lesson.id, idx);
        if (row?.status === 'ready' && row.data) {
          const l2 = await store.getLesson(lesson.id);
          return sendStored(emit, row.data, l2?.outline ?? null);
        }
        if (row?.status === 'failed') break;
      }
      emit({ type: 'error', message: 'This step is taking too long. Try again.', code: '409' });
    }, req);
  }

  return ndjson(async (emit, signal) => {
    emit({ type: 'stage', stage: idx === 0 && !lesson.outline ? 'read' : 'step' });
    try {
      await runStep(lesson as LessonRow, idx, emit, signal);
      emit({ type: 'end' });
    } catch (e) {
      await store.failStep(lesson.id, idx).catch(() => {});
      if (idx === 0) {
        await store.updateLesson(lesson.id, { status: 'failed' }).catch(() => {});
        if (mode === 'full' && lesson.created_by && lesson.charge) {
          await admin().rpc('refund_lesson', { p_user: lesson.created_by, p_kind: lesson.charge }).then(() => undefined, () => undefined);
        }
      }
      if (e instanceof GenError) { emit({ type: 'error', message: e.message, code: e.code }); return; }
      console.error(`[chalk] step ${idx + 1} of ${lesson.id} failed`, e);
      // The real reason helps you debug, but only owners see it; everyone else gets a plain message.
      const detail = mode !== 'full' || user?.owner;
      emit({ type: 'error', message: detail ? (e instanceof Error ? e.message : String(e)).slice(0, 240) : 'Something went wrong writing this step. Try again.', code: 'gen' });
    }
  }, req);
}
