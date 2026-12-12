import { generateAside } from '@/lib/server/asides';
import { usageScope } from '@/lib/server/usage';
import { aiOn } from '@/lib/server/env';
import { fail, ndjson, readJson } from '@/lib/server/http';
import { lessonContext } from '@/lib/server/lessonctx';
import { simplerPrompt } from '@/lib/server/prompts';
import { store } from '@/lib/server/store';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // AI and voice usage made while handling this request is logged against the lesson
  return usageScope({ kind: 'simpler', lessonId: id }, () => handle(req, ctx));
}

async function handle(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await readJson(req);
  const idx = Number(body?.step);
  const ctx = await lessonContext(id, idx);
  if (!ctx) return fail(404, 'Step not found.');
  const cached = ctx.step.simpler?.length ? ctx.step.simpler : await store.getAside(id, idx, 'simpler', '');
  if (cached?.length) return ndjson(async (emit) => { cached.forEach((s) => emit({ type: 'seg', ...s })); emit({ type: 'end' }); });
  if (!aiOn) return fail(503, 'A simpler version needs the AI key.', 'no_ai');
  return ndjson(async (emit, signal) => {
    const segs = await generateAside({
      kind: 'simpler', emit, signal, storeAudioUnder: `${id}/aside/simpler-${idx}`,
      prompt: simplerPrompt(ctx.title, ctx.step.title, ctx.step.segs.map((s) => s.say), ctx.refs),
    });
    if (segs.length) await store.saveAside(id, idx, 'simpler', '', segs);
    emit({ type: 'end' });
  }, req);
}
