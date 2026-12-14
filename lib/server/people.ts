import { normEmail } from '@/lib/email';
import { env } from './env';
import { isOwnerPhone } from './supabase';

/** What kind of person an account is, for Admin. Linked or adopted guests are ONE person ("converted"). */
export type Kind = 'guest' | 'converted' | 'direct' | 'owner' | 'empty';
export interface ProfileLite { id: string; email: string | null; phone: string | null; guest?: boolean | null; was_guest?: boolean | null }

export function kindOf(p: ProfileLite, lessons = 0): Kind {
  if ((p.email && env.ownerEmails.includes(normEmail(p.email))) || isOwnerPhone(p.phone)) return 'owner';
  if (p.was_guest) return 'converted';
  if (p.email || p.phone) return 'direct';
  // no email or phone: a guest login. Only counts once it started a lesson.
  return p.guest || lessons > 0 ? 'guest' : 'empty';
}

export const KIND_LABEL: Record<Kind, string> = {
  guest: 'Guest, never signed in',
  converted: 'Started as a guest, then signed in',
  direct: 'Signed in straight away',
  owner: 'Owner',
  empty: 'Opened the app only',
};
