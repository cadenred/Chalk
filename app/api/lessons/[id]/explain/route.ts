import { generateAside } from '@/lib/server/asides';
import { usageScope } from '@/lib/server/usage';
import { aiOn } from '@/lib/server/env';
import { fail, ndjson, readJson, str } from '@/lib/server/http';
import { lessonContext } from '@/lib/server/lessonctx';
import { explainPrompt } from '@/lib/server/prompts';
import { store } from '@/lib/server/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** "How did that come up?" for a tapped or circled ref. Cached per lesson, step and ref. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // AI and voice usage made while handling this request is logged against the lesson
  return usageScope({ kind: 'explain', lessonId: id }, () => handle(req, ctx));
}

async function handle(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson(req);
  const idx = Number(body?.step);
  const ref = str(body?.ref, 120);
  if (!ref) return fail(400, 'Nothing tapped.');
  const ctx = await lessonContext(id, idx);
  if (!ctx) return fail(404, 'Step not found.');
  const label = ctx.refs[ref] || str(body?.label, 80) || ref;
  const cached = await store.getAside(id, idx, 'explain', ref);
  if (cached?.length) return ndjson(async (emit) => { cached.forEach((s) => emit({ type: 'seg', ...s })); emit({ type: 'end' }); });
  if (!aiOn) return fail(503, 'Explanations need the AI key.', 'no_ai');
  const mentions = (Array.isArray(body?.mentions) ? body!.mentions : []).map((m) => str(m, 400)).filter(Boolean).slice(-6);
  return ndjson(async (emit, signal) => {
    const segs = await generateAside({
      kind: 'explain', label, emit, signal, storeAudioUnder: `${id}/aside/explain-${idx}`,
      prompt: explainPrompt(ctx.title, ctx.step.title, ref, label, mentions, ctx.refs),
    });
    if (segs.length) await store.saveAside(id, idx, 'explain', ref, segs);
    emit({ type: 'end' });
  }, req);
}
