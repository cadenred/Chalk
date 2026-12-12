import { aiOn, mode } from '@/lib/server/env';
import { embed } from '@/lib/server/embed';
import { fail, json, readJson, str } from '@/lib/server/http';
import { store } from '@/lib/server/store';
import { admin, currentUser } from '@/lib/server/supabase';
import { DEMO, DEMO_ID } from '@/lib/demo';

export const dynamic = 'force-dynamic';

const demoItem = { id: DEMO_ID, slug: DEMO_ID, title: DEMO.outline.title, subject: DEMO.outline.subject, query: "Teach me Thevenin's theorem", step_count: DEMO.steps.length, duration_s: 300, plays: 0 };

/** Library list, or search with ?q= */
export async function GET(req: Request) {
  const q = str(new URL(req.url).searchParams.get('q'), 200);
  try {
    if (!q) {
      const items = await store.library(60);
      return json({ items: [demoItem, ...items] });
    }
    const emb = await embed(q, 'RETRIEVAL_QUERY');
    const items = await store.search(q, emb, 20);
    const demoHit = /th[eé]venin/i.test(q) ? [{ ...demoItem, score: 2 }] : [];
    return json({ items: [...demoHit, ...items] });
  } catch (e) {
    console.error('[chalk] library', e);
    return json({ items: [demoItem] });
  }
}

/** Start a new lesson: charge one lesson, create the row. Generation starts when the player opens step 0. */
export async function POST(req: Request) {
  const body = await readJson(req);
  const query = str(body?.query, 300);
  if (query.length < 3) return fail(400, 'Ask a question first.');
  if (!aiOn) return fail(503, 'New lessons need an AI key (ANTHROPIC_API_KEY or GEMINI_API_KEY), or CHALK_FAKE_AI=1 to test. The library and demo still work.', 'no_ai');
  if (mode !== 'full') {
    const id = await store.createLesson(query, null);
    return json({ id });
  }
  const user = await currentUser();
  if (!user) return fail(401, 'Sign in to start a new lesson.');
  if (user.owner) return json({ id: await store.createLesson(query, user.id, null) });
  const { data: charge, error } = await admin().rpc('spend_lesson', { p_user: user.id });
  if (error) { console.error('[chalk] spend', error); return fail(500, 'Could not check your balance.'); }
  if (!charge) return fail(402, "You're out of lessons. Top up to start this one.");
  try {
    const id = await store.createLesson(query, user.id, charge as string);
    return json({ id, charged: charge });
  } catch (e) {
    await admin().rpc('refund_lesson', { p_user: user.id, p_kind: charge });
    console.error('[chalk] create lesson', e);
    return fail(500, 'Could not start the lesson.');
  }
}
