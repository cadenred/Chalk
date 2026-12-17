import { randomUUID } from 'crypto';
import { z } from 'zod';
import { normEmail } from '@/lib/email';
import { PLANS, fairUseDay } from '@/lib/server/env';
import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { parseBody } from '@/lib/server/schemas';
import { admin } from '@/lib/server/supabase';
import { friendlyPass } from '@/lib/passnames';

export const dynamic = 'force-dynamic';

const Body = z.object({
  to: z.string().trim().min(1).max(200), // a user id or an email
  plan: z.string().trim().max(20).optional(), // a pass id from PLANS, or 'custom'
  days: z.number().int().min(1).max(400).optional(), // for custom
  note: z.string().trim().max(300).optional(), // private, for the owner's records
});

/** Owner: the passes that can be given. */
export async function GET() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  return json({ passes: PLANS.filter((p) => p.kind === 'pass').map((p) => ({ id: p.id, name: p.name, days: p.days })) });
}

const until = (d: Date, days: number) => d.toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', ...(days <= 2 ? { hour: 'numeric', minute: '2-digit' } : {}) });

/** Owner: give someone a pass. It stacks onto any pass they have, like a purchase, and costs them nothing. */
export async function POST(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  const db = admin();

  let to: string | null = null;
  if (/^[0-9a-f-]{36}$/i.test(b.to)) to = b.to;
  else {
    const want = normEmail(b.to);
    const { data: ps } = await db.from('profiles').select('id,email').not('email', 'is', null).limit(20000);
    to = ((ps || []).find((p) => normEmail(p.email as string) === want)?.id as string | undefined) ?? null;
    if (!to) return fail(404, 'No one with that email has signed in yet.');
  }

  let name: string, days: number;
  if (b.plan && b.plan !== 'custom') {
    const p = PLANS.find((x) => x.id === b.plan && x.kind === 'pass');
    if (!p || p.kind !== 'pass') return fail(400, 'Pick one of the passes.');
    name = p.name; days = p.days ?? 1;
  } else {
    if (!b.days) return fail(400, 'Say how many days.');
    days = b.days;
    name = friendlyPass(days === 1 ? 'Day Pass' : days === 7 ? 'Week Pass' : `${days}-Day Pass`);
  }

  const ref = `gift_${randomUUID()}`;
  const { data: end, error } = await db.rpc('give_pass', { p_ref: ref, p_user: to, p_days: days, p_name: name, p_note: b.note || null });
  if (error) return fail(500, /give_pass/.test(error.message) ? 'Run the 0018 migration first.' : /no such person/.test(error.message) ? 'That person has no profile yet.' : `Could not give it: ${error.message}`);

  // A one-time popup for them, through the same messages as What's new.
  const endAt = new Date(end as string);
  const { data: news } = await db.from('announcements').insert({
    title: `You've got a free ${name}`,
    body: `It's on Creide. Learn up to ${fairUseDay} lessons a day until ${until(endAt, days)}. Enjoy it.`,
    to_user: to,
    ends_at: endAt.toISOString(),
  }).select('id').single();
  if (news) {
    const { data: pr } = await db.from('payments').select('raw').eq('reference', ref).maybeSingle();
    await db.from('payments').update({ raw: { ...((pr?.raw as object) || {}), news: news.id } }).eq('reference', ref);
  }
  return json({ ok: true, reference: ref, until: endAt.toISOString(), name });
}

/** Owner: take a gift back. The days come off their pass, and the popup goes if they haven't seen it. */
export async function DELETE(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const ref = new URL(req.url).searchParams.get('ref') || '';
  if (!/^gift_[0-9a-f-]{36}$/i.test(ref)) return fail(400, 'Bad gift.');
  const db = admin();
  const { data: row } = await db.from('payments').select('raw').eq('reference', ref).maybeSingle();
  const { data: ok, error } = await db.rpc('revoke_gift', { p_ref: ref });
  if (error) return fail(500, error.message);
  if (!ok) return fail(404, 'That gift was already taken back.');
  const nid = Number((row?.raw as { news?: number } | null)?.news);
  if (Number.isInteger(nid) && nid > 0) await db.from('announcements').delete().eq('id', nid);
  return json({ ok: true });
}
