import { generateAside } from '@/lib/server/asides';
import { usageScope } from '@/lib/server/usage';
import { applyPriority } from '@/lib/server/priority';
import { aiOn, mode } from '@/lib/server/env';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { ExplainBody, parseBody } from '@/lib/server/schemas';
import { currentUser } from '@/lib/server/supabase';
import { fail, ndjson } from '@/lib/server/http';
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
  const body = await parseBody(req, ExplainBody, 'Nothing tapped.');
  if (body instanceof Response) return body;
  const idx = body.step;
  const ref = body.ref;
  if (!ref) return fail(400, 'Nothing tapped.');
  const ctx = await lessonContext(id, idx);
  if (!ctx) return fail(404, 'Step not found.');
  // Only things that are really on this lesson's board can be explained (no made-up refs).
  if (!ctx.knows(ref)) return fail(404, 'That part is not on the board.');
  const label = ctx.allRefs[ref] || body.label || ref;
  const cached = await store.getAside(id, idx, 'explain', ref);
  if (cached?.length) return ndjson(async (emit) => { cached.forEach((s) => emit({ type: 'seg', ...s })); emit({ type: 'end' }); });
  if (!aiOn) return fail(503, 'Explanations aren’t available right now.', 'no_ai');
  // A new explanation costs an AI call: signed-in people only (full mode), rate limited.
  const user = mode === 'full' ? await currentUser({ guests: true }) : null;
  if (mode === 'full' && !user) return fail(401, 'Sign in to ask about this part.');
  const limited = await rateLimit(req, 'aside', LIMITS.aside, user?.id);
  if (limited) return limited;
  await applyPriority({ userId: user?.id, owner: user?.owner, guest: user?.guest, aiMode: user?.aiMode, lessonId: id }).catch(() => {});
  const mentions = body.mentions;
  return ndjson(async (emit, signal) => {
    const segs = await generateAside({
      kind: 'explain', label, refs: ctx.refs, emit, signal, storeAudioUnder: `${id}/aside/explain-${idx}`,
      prompt: explainPrompt(ctx.title, ctx.step.title, ref, label, mentions, ctx.refs),
    });
    if (segs.length) await store.saveAside(id, idx, 'explain', ref, segs);
    emit({ type: 'end' });
  }, req);
}
