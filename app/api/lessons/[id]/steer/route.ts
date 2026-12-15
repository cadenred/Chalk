import { z } from 'zod';
import { aiOn, mode } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { parseBody } from '@/lib/server/schemas';
import { REFUSED_MSG, moderate } from '@/lib/server/moderation';
import { store } from '@/lib/server/store';
import { admin, currentUser } from '@/lib/server/supabase';
import { usageScope } from '@/lib/server/usage';
import { refundOne, today, useOne } from '@/lib/server/charge';
import { appendGuide, newOutline, planSteer, privateCopy, rewriteOwn } from '@/lib/server/steer';
import { DEMO_ID, staticLesson } from '@/lib/demo';
import type { Outline, Step } from '@/lib/types';

export const dynamic = 'force-dynamic';

const Body = z.object({
  mode: z.enum(['auto', 'redirect', 'continue']),
  text: z.string().trim().min(2).max(400),
  step: z.number().int().min(-1).max(80),
  confirm: z.boolean().optional(),
});

/**
 * Keep going after the end ("continue") or change how the rest is taught ("redirect"; "auto" first checks
 * whether it's just a question). Answers { kind } and, when the lesson changes, { id, step } to play from.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return usageScope({ kind: 'intent', lessonId: id }, () => handle(req, id));
}

async function handle(req: Request, id: string) {
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  if (!aiOn) return fail(503, 'That isn’t available right now.', 'no_ai');
  if (mode !== 'full') return fail(400, 'Changing a lesson needs the full app (Supabase) set up.');
  const user = await currentUser({ guests: true });
  if (!user) return fail(401, 'Sign in to keep going.');
  const limited = await rateLimit(req, 'lesson', LIMITS.lesson, user.id);
  if (limited) return limited;
  if ((await moderate(b.text)) === 'refuse') return fail(400, REFUSED_MSG, 'refused');

  // the lesson as the learner sees it
  const st = staticLesson(id);
  if (st && id !== DEMO_ID) return json({ kind: 'unrelated' });
  const row = st ? null : await store.getLesson(id);
  if (!st && !row) return fail(404, 'Lesson not found.');
  const mine = !!row && row.created_by === user.id;
  if (row && row.status !== 'complete' && !mine && !user.owner) return fail(404, 'Lesson not found.');
  const outline: Outline | null = st ? st.outline : row!.outline;
  if (!outline) return fail(409, 'Step 1 is still being written.');
  const steps: Step[] = st ? st.steps : await store.allSteps(row!.id);
  const total = outline.chapters.reduce((t, c) => t + c.steps.length, 0);
  const at = Math.max(0, Math.min(b.step, total - 1));

  const plan = await planSteer({ title: outline.title, outline, at, text: b.text, mode: b.mode });
  if (plan.kind === 'question' || plan.kind === 'unclear' || plan.kind === 'unrelated') return json({ kind: plan.kind });

  // continue: keep every step; redirect: keep what's before the step they're on
  const keep = plan.kind === 'continue' ? Math.min(steps.length, total) : Math.min(at, steps.length);
  if (keep + plan.steps.length > 60) return json({ kind: 'unrelated' }); // very long already: a fresh lesson works better
  const ol = newOutline(outline, keep, plan.chapter, plan.steps);
  const guide = appendGuide(row?.guide, plan.kind === 'continue' ? `After the lesson they asked: "${b.text}". ${plan.instruction}` : `At step ${at + 1} they asked: "${b.text}". ${plan.instruction}`);

  // Their own lesson that isn't in the library: change it in place. Anything else: their private copy.
  const inPlace = mine && !!row && (row.status !== 'complete' || !!row.hidden);
  const sameDay = mine && row!.charged_day === today();
  let charge: string | null = null;
  // a copy of a shared lesson costs a lesson: say so first, and only go ahead once they've agreed
  if (!inPlace && !user.owner && !sameDay && !b.confirm) return json({ kind: 'confirm' });
  if (!user.owner && !sameDay) {
    const c = await useOne(user, req);
    if (c instanceof Response) return c;
    charge = c;
  }
  try {
    let target: string;
    if (inPlace) {
      await rewriteOwn(row!, keep);
      target = row!.id;
      await store.updateLesson(target, {
        outline: ol, step_count: keep + plan.steps.length, status: 'generating', guide, hidden: true,
        hidden_reason: row!.hidden_reason === 'sensitive' ? 'sensitive' : 'personal', error: null,
        ...(charge ? { charge, charged_day: today() } : {}),
      });
    } else {
      target = await privateCopy({ id: row?.id, query: st ? st.query : row!.query, title: outline.title, subject: outline.subject, outline: ol }, steps, user.id, keep);
      await store.updateLesson(target, {
        step_count: keep + plan.steps.length, guide, charge: charge ?? (sameDay ? row!.charge ?? null : null),
        charged_day: charge || sameDay ? today() : null, ai_first: user.guest || !!row?.ai_first,
      });
    }
    return json({ kind: plan.kind, id: target, step: keep, copy: !inPlace });
  } catch (e) {
    console.error('[chalk] steer', e);
    if (charge) await refundOne(user.id, charge);
    return fail(500, 'Couldn’t change the lesson. Try again.');
  } finally {
    admin(); // keep the import used in every build mode
  }
}
