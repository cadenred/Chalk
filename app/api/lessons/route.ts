import { aiOn, env, fairUseDay, mode } from '@/lib/server/env';
import { embed } from '@/lib/server/embed';
import { fail, json, str } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { LessonBody, parseBody } from '@/lib/server/schemas';
import { REFUSED_MSG, moderate } from '@/lib/server/moderation';
import { store } from '@/lib/server/store';
import { admin, clientIds, currentUser } from '@/lib/server/supabase';
import { ABOUT, ABOUT_ID, DEMO, DEMO_ID, isAboutApp } from '@/lib/demo';

export const dynamic = 'force-dynamic';

const aboutItem = { id: ABOUT_ID, slug: ABOUT_ID, title: ABOUT.outline.title, subject: ABOUT.outline.subject, query: ABOUT.query, step_count: ABOUT.steps.length, duration_s: 120, plays: 0 };
const demoItem = { id: DEMO_ID, slug: DEMO_ID, title: DEMO.outline.title, subject: DEMO.outline.subject, query: "Teach me Thevenin's theorem", step_count: DEMO.steps.length, duration_s: 300, plays: 0 };

/** Library list, or search with ?q= */
export async function GET(req: Request) {
  const q = str(new URL(req.url).searchParams.get('q'), 200);
  try {
    if (!q) {
      const items = await store.library(60);
      return json({ items: [demoItem, aboutItem, ...items] });
    }
    const limited = await rateLimit(req, 'search', LIMITS.search);
    if (limited) return limited;
    const emb = await embed(q, 'RETRIEVAL_QUERY');
    const items = await store.search(q, emb, 20);
    const demoHit = /th[eé]venin/i.test(q) ? [{ ...demoItem, score: 2 }] : isAboutApp(q) ? [{ ...aboutItem, score: 2 }] : [];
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
  const query = body.query;
  if (query.length < 3) return fail(400, 'Ask a question first.');
  // Before anything is charged: explicit requests are refused; sensitive ones stay out of the library.
  const verdict = await moderate(query);
  if (verdict === 'refuse') return fail(400, REFUSED_MSG, 'refused');
  const keepPrivate = async (id: string) => { if (verdict === 'private') await store.updateLesson(id, { hidden: true, hidden_reason: 'sensitive' }).catch((e) => console.error('[chalk] hide', e)); return id; };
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
  if (user.guest) {
    // Guest mode: one new lesson per phone per day (from the same allowance the phone's accounts use),
    // and a generous cap per network. Library lessons stay free and unlimited.
    if (!env.guestOn) return fail(401, 'Sign in to start a new lesson.');
    const { ip, device } = clientIds(req);
    const { data: g, error: ge } = await admin().rpc('use_guest_lesson', { p_user: user.id, p_device: device, p_ip: ip, p_ip_cap: env.guestPerIpDay });
    if (ge) { console.error('[chalk] guest lesson (run migration 0010_guest.sql?)', ge.message); return fail(401, 'Sign in to start a new lesson.'); }
    if (g !== 'free') return fail(402, `Sign in to keep going. You get ${env.freePerDay} free lesson${env.freePerDay === 1 ? '' : 's'} every day.`, 'guest_limit');
    try {
      const id = await keepPrivate(await store.createLesson(query, user.id, 'free'));
      return json({ id, charged: 'free', guest: true });
    } catch (e) {
      await admin().rpc('refund_lesson', { p_user: user.id, p_kind: 'free' });
      console.error('[chalk] create guest lesson', e);
      return fail(500, 'Could not start the lesson.');
    }
  }
  if (user.owner) return json({ id: await keepPrivate(await store.createLesson(query, user.id, null)) });
  const { data: charge, error } = await admin().rpc('use_lesson', { p_user: user.id, p_cap: fairUseDay, p_free: env.freePerDay });
  if (error) { console.error('[chalk] spend', error); return fail(500, 'Could not check your balance.'); }
  if (charge === 'cap') return fail(429, `You've made ${fairUseDay} new lessons today. More tomorrow, and the library is always free.`, 'daily');
  if (!charge) return fail(402, `You've used today's free lessons. They refill at midnight, or a pass gives you up to ${fairUseDay} new lessons a day.`);
  try {
    const id = await keepPrivate(await store.createLesson(query, user.id, charge as string));
    return json({ id, charged: charge });
  } catch (e) {
    await admin().rpc('refund_lesson', { p_user: user.id, p_kind: charge });
    console.error('[chalk] create lesson', e);
    return fail(500, 'Could not start the lesson.');
  }
}
