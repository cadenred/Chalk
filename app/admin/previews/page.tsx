'use client';
import Link from 'next/link';
import { AdminShell } from '@/components/admin/AdminShell';
import { keepScroll } from '@/lib/client/admin';

/** Everything the owner can't normally see. Previews save nothing and change nothing for anyone. */
const GROUPS: { title: string; items: [string, string, string][] }[] = [
  { title: 'First visit', items: [
    ['/?landing=1', 'Website', 'What signed-out visitors see first'],
    ['/welcome?preview=1&step=0', 'Onboarding', 'The three first-time screens'],
    ['/?pv=welcome', 'Welcome sheet', 'Shown once after a new account is made'],
    ['/?pv=signin', 'Sign-in sheet', 'When a signed-out visitor asks something'],
    ['/?pv=guestfail', 'Guest couldn’t start', 'The reason a guest sees instead of a lesson'],
  ] },
  { title: 'Limits and paying', items: [
    ['/credits?wall=1', 'Daily limit hit', 'Plans, opened because today’s free lessons are used'],
    ['/credits', 'Plans', 'The paywall itself'],
    ['/?pv=cap', 'Fair-use cap', 'The message after the daily maximum on a pass'],
    ['/?pv=passlapse', 'Pass ended question', 'Asked once after a pass ends'],
  ] },
  { title: 'Inside a lesson', items: [
    ['/l/demo?pv=busy', 'Busy', 'Everyone, when the AI is overloaded'],
    ['/l/demo?pv=busy_upgrade', 'Busy, upgrade', 'Free users when pass holders get priority'],
    ['/l/demo?pv=busy_guest', 'Busy, guest', 'Guests when the AI is overloaded'],
    ['/l/demo?pv=guest_limit', 'Guest limit', 'A guest who has used today’s lesson'],
    ['/l/demo?pv=error', 'Step error', 'A step that couldn’t be written'],
    ['/l/demo?pv=start_error', 'Start error', 'A lesson that couldn’t start'],
    ['/l/demo?pv=askfail', 'Question failed', 'A question that got no answer'],
    ['/l/demo?pv=break', 'Break', 'The suggested break'],
    ['/l/demo?pv=end', 'Lesson end', 'Signed-in people'],
    ['/l/demo?pv=end_guest', 'Lesson end, guest', 'With the sign-in button'],
    ['/l/demo?pv=rate', 'Rating', 'The thumbs question at the end'],
    ['/l/demo?pv=unfinished', 'Unfinished lesson', 'What you see on a half-written lesson'],
  ] },
  { title: 'Messages', items: [
    ['/?pv=news', 'Message popup', 'The newest message you sent, or a sample'],
    ['/?pv=reply', 'Feedback reply', 'The \u201cAbout your message\u201d popup: their words and your reply'],
  ] },
];

export default function AdminPreviews() {
  return (
    <AdminShell>
      <p className="muted adm-pad" style={{ fontSize: 13 }}>Each one opens the real screen with that state switched on, for you only. Nothing is saved or sent.</p>
      {GROUPS.map((g) => (
        <section key={g.title}>
          <h2 className="adm-h">{g.title}</h2>
          <ul className="pv-list">
            {g.items.map(([href, t, s]) => <li key={href}><Link href={href} onClick={keepScroll}><b>{t}</b><span>{s}</span></Link></li>)}
          </ul>
        </section>
      ))}
    </AdminShell>
  );
}
