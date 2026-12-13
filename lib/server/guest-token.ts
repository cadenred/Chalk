import 'server-only';
import { createHmac, timingSafeEqual } from 'crypto';
import { env } from './env';

/* A guest's proof of who they were, so their lesson can move to the Google account they sign in to. */
const sign = (body: string) => createHmac('sha256', `chalk-guest|${env.supabaseSecret}`).update(body).digest('base64url');

export function guestToken(guestId: string) {
  const body = `${guestId}.${Date.now() + 60 * 60_000}`; // valid for an hour
  return `${Buffer.from(body).toString('base64url')}.${sign(body)}`;
}

export function readGuestToken(token: string): string | null {
  const [b, sig] = String(token || '').split('.');
  if (!b || !sig) return null;
  const body = Buffer.from(b, 'base64url').toString();
  const want = Buffer.from(sign(body)), got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  const [id, exp] = body.split('.');
  if (!/^[0-9a-f-]{36}$/i.test(id) || !(Number(exp) > Date.now())) return null;
  return id;
}
