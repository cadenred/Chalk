import { z } from 'zod';
import { fail, json } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { parseBody } from '@/lib/server/schemas';
import { admin } from '@/lib/server/supabase';
import { normEmail } from '@/lib/email';
import { ownImage } from '@/lib/server/news-photos';

export const dynamic = 'force-dynamic';

const Body = z.object({
  title: z.string().trim().max(80).optional(),
  body: z.string().trim().min(1).max(1200),
  to: z.string().trim().max(200).optional(), // empty = everyone; a user id or an email
  ends: z.string().datetime().nullable().optional(),
  image: z.string().max(500).nullable().optional(), // a built-in or uploaded picture; null = none
});

/** Owner: every message sent, newest first. */
export async function GET() {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const { data, error } = await admin().from('announcements').select('*').order('created_at', { ascending: false }).limit(200);
  if (error) return fail(500, `Could not read messages: ${error.message}. Did you run the 0014 migration?`);
  const ids = [...new Set((data || []).map((n) => n.to_user).filter(Boolean))] as string[];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: ps } = await admin().from('profiles').select('id,name,email').in('id', ids);
    for (const p of ps || []) names.set(p.id as string, (p.name || p.email || 'One person') as string);
  }
  return json({ news: (data || []).map((n) => ({ ...n, toName: n.to_user ? names.get(n.to_user as string) || 'One person' : null })) });
}

/** Owner: send a message to everyone or one person. It pops up once on their next open. */
export async function POST(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const b = await parseBody(req, Body);
  if (b instanceof Response) return b;
  let to: string | null = null;
  const t = (b.to || '').trim();
  if (t) {
    if (/^[0-9a-f-]{36}$/i.test(t)) to = t;
    else {
      const want = normEmail(t);
      const { data: ps } = await admin().from('profiles').select('id,email').not('email', 'is', null).limit(20000);
      to = ((ps || []).find((p) => normEmail(p.email as string) === want)?.id as string | undefined) ?? null;
      if (!to) return fail(404, 'No one with that email has signed in.');
    }
  }
  const row = { title: b.title || null, body: b.body, to_user: to, ends_at: b.ends ?? null };
  if (b.image && !ownImage(b.image)) return fail(400, 'Pick one of your pictures.');
  let { data, error } = await admin().from('announcements').insert({ ...row, image: b.image ?? null }).select('id').single();
  if (error && /image/.test(error.message)) ({ data, error } = await admin().from('announcements').insert(row).select('id').single()); // before migration 0015
  if (!data) return fail(500, `Could not send: ${error?.message}. Did you run the 0014 migration?`);
  return json({ ok: true, id: data.id });
}

const Edit = z.object({
  id: z.number().int().positive(),
  title: z.string().trim().max(80).optional(),
  body: z.string().trim().min(1).max(1200),
  ends: z.string().datetime().nullable().optional(),
  image: z.string().max(500).nullable().optional(),
  again: z.boolean().optional(), // show it again to people who already saw it
});

/** Owner: change a message already sent (text, picture, end date). It doesn't pop up again unless `again` is set. */
export async function PATCH(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const b = await parseBody(req, Edit);
  if (b instanceof Response) return b;
  if (b.image && !ownImage(b.image)) return fail(400, 'Pick one of your pictures.');
  const row: Record<string, unknown> = { title: b.title || null, body: b.body, ends_at: b.ends ?? null };
  if (b.again) row.created_at = new Date().toISOString();
  let { error } = await admin().from('announcements').update({ ...row, image: b.image ?? null }).eq('id', b.id);
  if (error && /image/.test(error.message)) ({ error } = await admin().from('announcements').update(row).eq('id', b.id)); // before migration 0015
  if (error) return fail(500, `Could not save: ${error.message}`);
  return json({ ok: true });
}

/** Owner: take a message down. */
export async function DELETE(req: Request) {
  const o = await requireOwner();
  if (o instanceof Response) return o;
  const id = Number(new URL(req.url).searchParams.get('id'));
  if (!Number.isInteger(id) || id <= 0) return fail(400, 'Bad id.');
  const { error } = await admin().from('announcements').delete().eq('id', id);
  if (error) return fail(500, error.message);
  return json({ ok: true });
}
