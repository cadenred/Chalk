import { generateAside } from '@/lib/server/asides';
import { usageScope } from '@/lib/server/usage';
import { applyPriority } from '@/lib/server/priority';
import { aiOn, env, mode } from '@/lib/server/env';
import { fail, ndjson } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { AskBody, parseBody } from '@/lib/server/schemas';
import { lessonContext } from '@/lib/server/lessonctx';
import { askPrompt } from '@/lib/server/prompts';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** A spoken question in the middle of a lesson. Signed-in users get a set number per lesson. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  // AI and voice usage made while handling this request is logged against the lesson
  return usageScope({ kind: 'ask', lessonId: id }, () => handle(req, ctx));
}

async function handle(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await parseBody(req, AskBody, "I didn't catch a question.");
  if (body instanceof Response) return body;
  const question = body.question;
  if (!question) return fail(400, "I didn't catch a question.");
  if (!aiOn) return fail(503, 'Questions aren’t available right now.', 'no_ai');
  const idx = body.step;
  const ctx = await lessonContext(id, idx);
  if (!ctx) return fail(404, 'Step not found.');
  if (mode === 'full') {
    const user = await currentUser({ guests: true });
    if (!user) return fail(401, 'Sign in to ask questions.');
    const limited = await rateLimit(req, 'ask', LIMITS.ask, user.id);
    if (limited) return limited;
    const { count } = await admin().from('questions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('lesson_id', id);
    let cap = env.asksPerLesson;
    if (!user.owner && !user.guest && (count ?? 0) >= cap) {
      // Pass holders have unlimited questions, with a quiet fair-use ceiling.
      const { data: pr } = await admin().from('profiles').select('pass_until').eq('id', user.id).maybeSingle();
      if (pr?.pass_until && new Date(pr.pass_until).getTime() > Date.now()) cap = env.asksPerLesson * 4;
    }
    if (!user.owner && !user.guest && (count ?? 0) >= cap) return fail(429, cap > env.asksPerLesson ? "That's a lot of questions on one lesson. Start a follow-up lesson to keep going." : `That's the ${env.asksPerLesson} questions for this lesson. Start a follow-up lesson to keep going.`, 'limit');
    await admin().from('questions').insert({ user_id: user.id, lesson_id: id, question });
    await applyPriority({ userId: user.id, owner: user.owner, guest: user.guest, aiMode: user.aiMode, lessonId: id }).catch(() => {});
  }
  else {
    const limited = await rateLimit(req, 'ask', LIMITS.ask);
    if (limited) return limited;
    await applyPriority({}).catch(() => {});
  }
  let earlier: string[] = [];
  if (mode === 'full') {
    const u = await currentUser({ guests: true });
    if (u) {
      const { data: qs } = await admin().from('questions').select('question').eq('user_id', u.id).eq('lesson_id', id).order('created_at', { ascending: false }).limit(4);
      earlier = (qs ?? []).map((r) => String(r.question).slice(0, 200)).slice(1).reverse(); // newest is this one
    }
  }
  const said = body.said;
  return ndjson(async (emit, signal) => {
    await generateAside({ kind: 'ask', refs: ctx.refs, emit, signal, prompt: askPrompt(ctx.title, ctx.step.title, question, said, body.board, ctx.refs, earlier) });
    emit({ type: 'end' });
  }, req);
}
