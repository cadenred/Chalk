import { env, mode } from '@/lib/server/env';
import { timingSafeEqual, createHash } from 'crypto';
import { fail, json } from '@/lib/server/http';
import { LIMITS, rateLimit } from '@/lib/server/ratelimit';
import { RegisterBody, parseBody } from '@/lib/server/schemas';
import { admin, isOwnerPhone } from '@/lib/server/supabase';
import { loginEmail, toE164 } from '@/lib/phone';

export const dynamic = 'force-dynamic';

/** Compare secrets in constant time (no timing hints). */
const same = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());

/**
 * Create a phone + password account for an owner number (OWNER_PHONES), locked to OWNER_PASSWORD.
 * Everyone else signs up with Google. Existing phone accounts can still sign in.
 */
export async function POST(req: Request) {
  if (mode !== 'full') return fail(400, 'Accounts are off on this server.');
  const limited = await rateLimit(req, 'register', LIMITS.register);
  if (limited) return limited;
  const body = await parseBody(req, RegisterBody, 'Use a password of at least 6 characters.');
  if (body instanceof Response) return body;
  const phone = toE164(body.phone);
  const password = body.password;
  if (!phone) return fail(400, 'Enter your phone number, e.g. 024 123 4567.');
  // New accounts sign up with Google. Phone + password is kept only for owner numbers.
  if (!isOwnerPhone(phone)) return fail(403, 'New accounts use Continue with Google.', 'google_only');
  if (env.ownerPassword && !same(password, env.ownerPassword)) return fail(403, 'Wrong password.');

  const { data, error } = await admin().auth.admin.createUser({
    email: loginEmail(phone),
    password,
    email_confirm: true,
    app_metadata: { phone },
  });
  if (error) {
    if (error.status === 422 || /already|exists|registered/i.test(error.message)) return json({ exists: true });
    console.error('[chalk] register', error);
    return fail(500, 'Could not create the account.');
  }
  await admin().from('profiles').upsert({ id: data.user.id, phone, free_claimed: true }, { onConflict: 'id' });
  return json({ created: true });
}
