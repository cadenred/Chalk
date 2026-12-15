import { z } from 'zod';
import { aiOn, env, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { parseBody } from '@/lib/server/schemas';
import { REFUSED_MSG, moderate } from '@/lib/server/moderation';
import { store } from '@/lib/server/store';
import { admin, currentUser } from '@/lib/server/supabase';
import { usageScope } from '@/lib/server/usage';
import { today } from '@/lib/server/charge';
import { quickText } from '@/lib/server/ai';
import { costInfo, fakeTriage, runTriage } from '@/lib/server/triage';
import { staticLesson } from '@/lib/demo';

export const dynamic = 'force-dynamic';

const Body = z.object({ text: z.string().trim().min(2).max(400), step: z.number().int().min(-1).max(80) });

/** What did they mean: a question, a change of direction, or a new topic? Answers { intent, say, topic, copy, cost }. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return usageScope({ kind: 'intent', lessonId: id }, () => handle(req, id));
}

async function handle(req: Request, id: string) {
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  if (!aiOn) return fail(503, 'That isn’t available right now.', 'no_ai');
  if (mode !== 'full') return json({ intent: 'question', say: '', topic: '', copy: false, cost: false });
  const user = await currentUser({ guests: true });
  if (!user) return fail(401, 'Sign in to ask questions.');
  const limited = await rateLimit(req, 'lesson', LIMITS.lesson, user.id);
  if (limited) return limited;
  if ((await moderate(b.text)) === 'refuse') return fail(400, REFUSED_MSG, 'refused');

  const st = staticLesson(id);
  const row = st ? null : await store.getLesson(id);
  if (!st && !row) return fail(404, 'Lesson not found.');
  const outline = st ? st.outline : row!.outline;
  if (!outline) return json({ intent: 'question', say: '', topic: '', copy: false, cost: false });
  const steps = outline.chapters.flatMap((c) => c.steps.map((s) => `${c.title}: ${s}`));
  const at = Math.max(0, Math.min(b.step, steps.length - 1));

  let recent: string[] = [];
  const { data: qs } = await admin().from('questions').select('question').eq('user_id', user.id).eq('lesson_id', id).order('created_at', { ascending: false }).limit(3);
  recent = (qs ?? []).map((r) => String(r.question).slice(0, 200)).reverse();

  const t = await runTriage(
    { title: outline.title, steps, at, recent, text: b.text },
    async (system, content) => (env.fakeAi ? fakeTriage(b.text) : quickText({ model: env.quickModel, system, content, maxTokens: 300, effort: 'low', kind: 'intent', helper: true })),
  );
  const mine = !!row && row.created_by === user.id;
  const info = costInfo({ mine, status: row?.status ?? 'complete', hidden: !!row?.hidden, owner: !!user.owner, sameDay: mine && row?.charged_day === today(), isStatic: !!st });
  return json({ ...t, ...info });
}
