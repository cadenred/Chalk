import { generateAside } from '@/lib/server/asides';
import { usageScope } from '@/lib/server/usage';
import { aiOn, env, mode } from '@/lib/server/env';
import { fail, ndjson, readJson, str } from '@/lib/server/http';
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
  const body = await readJson(req);
  const question = str(body?.question, 400);
  if (!question) return fail(400, "I didn't catch a question.");
  if (!aiOn) return fail(503, 'Questions need the AI key.', 'no_ai');
  const idx = Number(body?.step);
  const ctx = await lessonContext(id, idx);
  if (!ctx) return fail(404, 'Step not found.');
  if (mode === 'full') {
    const user = await currentUser();
    if (!user) return fail(401, 'Sign in to ask questions.');
    const { count } = await admin().from('questions').select('id', { count: 'exact', head: true }).eq('user_id', user.id).eq('lesson_id', id);
    if (!user.owner && (count ?? 0) >= env.asksPerLesson) return fail(429, `That's the ${env.asksPerLesson} questions for this lesson. Start a follow-up lesson to keep going.`, 'limit');
    await admin().from('questions').insert({ user_id: user.id, lesson_id: id, question });
  }
  const said = (Array.isArray(body?.said) ? body!.said : []).map((s) => str(s, 400)).slice(-8);
  return ndjson(async (emit, signal) => {
    await generateAside({ kind: 'ask', emit, signal, prompt: askPrompt(ctx.title, ctx.step.title, question, said, body?.board ?? [], ctx.refs) });
    emit({ type: 'end' });
  }, req);
}
