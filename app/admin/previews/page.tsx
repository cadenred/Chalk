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
    ['/credits', 'Plans', 'The paywall itself (read-only for you)'],
    ['/credits?pv=plans', 'Plans as a free user sees them', 'With Choose buttons, nothing is charged'],
    ['/credits?pv=pay', 'Pay screen', 'The MoMo screen, nothing is charged'],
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
    ['/l/demo?pv=end_copy', 'Lesson end, your own copy', 'Says \u201cSaved to My lessons.\u201d'],
    ['/l/demo?pv=recap', 'Chapter recap', 'Replay and Continue'],
    ['/l/demo?pv=recap_last', 'Last recap', 'Watch again, Finish, Keep going'],
    ['/l/demo?pv=rate', 'Rating', 'The thumbs question at the end'],
    ['/l/demo?pv=unfinished', 'Unfinished lesson', 'What you see on a half-written lesson'],
  ] },
  { title: 'Asking and changing direction', items: [
    ['/l/demo?pv=dir', 'Change direction', 'Your own lesson: the lesson isn\u2019t heading there'],
    ['/l/demo?pv=dir_copy', 'Change direction, library lesson', 'With the \u201cown copy, uses a lesson\u201d note'],
    ['/l/demo?pv=topic', 'New lesson offer', 'A totally different subject'],
    ['/l/demo?pv=choose', 'Answer or change', 'When Creide can\u2019t tell what you meant'],
    ['/l/demo?pv=confirm', 'Make your own version', 'The confirm sheet for a shared lesson'],
    ['/l/demo?pv=changing', 'Changing direction', 'The overlay while the lesson is re-planned'],
    ['/l/demo?pv=toast', 'Changing direction toast', 'The line shown at the moment of a switch'],
    ['/l/demo?pv=aside', 'Side answer bar', 'The slim Back to lesson pill'],
    ['/l/demo?pv=mic', 'Listening, lesson', 'The mic bar: cancel, wave, stop'],
    ['/?pv=mic', 'Listening, Home', 'The same bar in the ask box'],
  ] },
  { title: 'Home and menu', items: [
    ['/?pv=upgrade', 'Upgrade pill', 'Signed in, no pass, Home only'],
    ['/?pv=newdot', 'Gold new dot', 'On the + and the What\u2019s new row'],
    ['/admin/previews/wait', 'Page loading dots', 'Between tapping a link and the next page'],
    ['/api/lessons/demo/share', 'Share picture', 'What a shared link shows, labels in Caveat'],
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
            {g.items.map(([href, t, s]) => <li key={href}>{href.startsWith('/api/') ? <a href={href} target="_blank" rel="noopener"><b>{t}</b><span>{s}</span></a> : <Link href={href} onClick={keepScroll}><b>{t}</b><span>{s}</span></Link>}</li>)}
          </ul>
        </section>
      ))}
    </AdminShell>
  );
}
