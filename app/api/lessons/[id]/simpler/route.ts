import { generateAside } from '@/lib/server/asides';
import { usageScope } from '@/lib/server/usage';
import { applyPriority } from '@/lib/server/priority';
import { aiOn, mode } from '@/lib/server/env';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { SimplerBody, parseBody } from '@/lib/server/schemas';
import { currentUser } from '@/lib/server/supabase';
import { fail, ndjson } from '@/lib/server/http';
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
  const body = await parseBody(req, SimplerBody);
  if (body instanceof Response) return body;
  const idx = body.step;
  const ctx = await lessonContext(id, idx);
  if (!ctx) return fail(404, 'Step not found.');
  const cached = ctx.step.simpler?.length ? ctx.step.simpler : await store.getAside(id, idx, 'simpler', '');
  if (cached?.length) return ndjson(async (emit) => { cached.forEach((s) => emit({ type: 'seg', ...s })); emit({ type: 'end' }); });
  if (!aiOn) return fail(503, 'A simpler version isn’t available right now.', 'no_ai');
  // A new version costs an AI call: signed-in people only (full mode), rate limited.
  const user = mode === 'full' ? await currentUser({ guests: true }) : null;
  if (mode === 'full' && !user) return fail(401, 'Sign in for a simpler version.');
  const limited = await rateLimit(req, 'aside', LIMITS.aside, user?.id);
  if (limited) return limited;
  await applyPriority({ userId: user?.id, owner: user?.owner, guest: user?.guest, aiMode: user?.aiMode, lessonId: id }).catch(() => {});
  return ndjson(async (emit, signal) => {
    const segs = await generateAside({
      kind: 'simpler', refs: ctx.refs, emit, signal, storeAudioUnder: `${id}/aside/simpler-${idx}`,
      prompt: simplerPrompt(ctx.title, ctx.step.title, ctx.step.segs.map((s) => s.say), ctx.refs),
    });
    if (segs.length) await store.saveAside(id, idx, 'simpler', '', segs);
    emit({ type: 'end' });
  }, req);
}
