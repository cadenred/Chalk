import { aiOn, mode } from '@/lib/server/env';
import { after } from 'next/server';
import { backfillTags, expandQuery, tsTerms } from '@/lib/server/meaning';
import { fail, json, str } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { LessonBody, parseBody } from '@/lib/server/schemas';
import { REFUSED_MSG, moderate } from '@/lib/server/moderation';
import { store } from '@/lib/server/store';
import { currentUser } from '@/lib/server/supabase';
import { isFirstEver, refundOne, today, useOne } from '@/lib/server/charge';
import { DEMO, DEMO_ID } from '@/lib/demo';
import { SOLVE_PREFIX } from '@/lib/solve';

export const dynamic = 'force-dynamic';

const demoItem = { id: DEMO_ID, slug: DEMO_ID, title: DEMO.outline.title, subject: DEMO.outline.subject, query: "Teach me Thevenin's theorem", step_count: DEMO.steps.length, duration_s: 300, plays: 0 };

/** Library list, or search with ?q= */
export async function GET(req: Request) {
  const q = str(new URL(req.url).searchParams.get('q'), 200);
  try {
    if (!q) {
      const items = await store.library(60);
      after(() => backfillTags(3).catch(() => 0)); // older lessons get their card photo and search words a few at a time
      return json({ items: [demoItem, ...items] });
    }
    const limited = await rateLimit(req, 'search', LIMITS.search);
    if (limited) return limited;
    // related words from the small AI, so a search finds lessons by meaning, not just matching words
    const terms = tsTerms([q, ...(await expandQuery(q))]);
    const items = await store.search(q, null, 20, terms);
    after(() => backfillTags(3).catch(() => 0)); // older lessons get their search words a few at a time
    const demoHit = /th[eé]venin/i.test(q) ? [{ ...demoItem, score: 2 }] : [];
    return json({ items: [...demoHit, ...items] });
  } catch (e) {
    console.error('[chalk] library', e);
    return json({ items: [demoItem] });
  }
}

/** Start a new lesson: charge one lesson, create the row. Generation starts when the player opens step 0. */
export async function POST(req: Request) {
  const body = await parseBody(req, LessonBody, 'Ask a question first.');
  if (body instanceof Response) return body;
  const solve = !!body.solve;
  if (!solve && body.query.length > 300) return fail(400, 'That question is too long.');
  if (body.query.length < 3) return fail(400, 'Ask a question first.');
  // A snapped question is stored with a marker so it is solved and checked, and stays out of the library (it is someone's homework).
  const query = solve ? SOLVE_PREFIX + body.query : body.query;
  // Before anything is charged: explicit requests are refused; sensitive ones stay out of the library.
  const verdict = await moderate(body.query.slice(0, 1500));
  if (verdict === 'refuse') return fail(400, REFUSED_MSG, 'refused');
  const keepPrivate = async (id: string) => { if (solve) await store.updateLesson(id, { hidden: true, hidden_reason: verdict === 'private' ? 'sensitive' : 'personal' }).catch((e) => console.error('[chalk] hide', e)); else if (verdict === 'private') await store.updateLesson(id, { hidden: true, hidden_reason: 'sensitive' }).catch((e) => console.error('[chalk] hide', e)); return id; };
  if (!aiOn) { console.error('[chalk] no AI key set: add ANTHROPIC_API_KEY or GEMINI_API_KEY, or CHALK_FAKE_AI=1 to test'); return fail(503, 'New lessons aren\u2019t available right now. The library still works.', 'no_ai'); }
  if (mode !== 'full') {
    const limited = await rateLimit(req, 'lesson', LIMITS.lesson);
    if (limited) return limited;
    const id = await keepPrivate(await store.createLesson(query, null));
    return json({ id });
  }
  const user = await currentUser({ guests: true });
  if (!user) return fail(401, 'Sign in to start a new lesson.');
  const limited = await rateLimit(req, 'lesson', LIMITS.lesson, user.id);
  if (limited) return limited;
  // One of today's lessons (guests: the phone's one guest lesson). Owners use nothing.
  const charge = await useOne(user, req);
  if (charge instanceof Response) return charge;
  try {
    const id = await keepPrivate(await store.createLesson(query, user.id, charge));
    // Every guest lesson, and a signed-in person's first lesson each day, is written by Claude so it always works.
    const first = !user.owner && (user.guest || (await isFirstEver(user.id, id)));
    await store.updateLesson(id, { ...(first ? { ai_first: true } : {}), ...(charge ? { charged_day: today() } : {}) }).catch((e) => console.warn('[chalk] lesson flags (run migration 0012?)', e?.message));
    return json({ id, charged: charge, ...(user.guest ? { guest: true } : {}) });
  } catch (e) {
    await refundOne(user.id, charge);
    console.error('[chalk] create lesson', e);
    return fail(500, 'Could not start the lesson.');
  }
}
