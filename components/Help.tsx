'use client';
import { HelpFeedback } from './Feedback';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { Icon } from './Icon';
import { perDay } from '@/lib/client/refill';
import { perDayCap } from '@/lib/plans';

/** Open the help sheet from anywhere (menu, corner button, player header). */
export const openHelp = () => window.dispatchEvent(new Event('chalk:help'));

/** Small "?" button. The corner one sits top-right on every screen except the player, which has its own in the header. */
export function HelpButton({ corner }: { corner?: boolean }) {
  const path = usePathname();
  if (corner && (path.startsWith('/l/') || path.startsWith('/help'))) return null;
  return (
    <button className={'round helpbtn' + (corner ? ' corner' : '')} aria-label="Help" onClick={openHelp}>
      <Icon name="help" />
    </button>
  );
}

const GUIDE: { icon: string; title: string; text: string }[] = [
  { icon: 'mic', title: 'Ask out loud', text: 'Tap the mic, speak, then tap it again. The lesson pauses and answers on the board.' },
  { icon: 'keyboard', title: 'Or type it', text: 'Tap the keyboard button to type a question instead.' },
  { icon: 'lesson', title: 'Tap or circle', text: 'Tap anything drawn, or circle it, to hear how it came up.' },
  { icon: 'replay', title: 'Simpler', text: 'Hear the current step again in plainer words.' },
  { icon: 'next', title: 'Move around', text: 'Tap the progress dashes, drag along them, or double-tap the sides of the board to skip 10 seconds.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'How does paying work?', a: 'A new lesson is one Creide builds just for you. You get {free} every day, refilled at midnight. Want more? A pass gives you {cap} for a set time: a day (24 hours from when you pay), a week, a month or 3 months. You pay once with mobile money and nothing renews. Lessons already in the library are always free to watch. Questions during a lesson are included: up to {asks} per lesson, or {asks4} on a pass.' },
  { q: 'Why did a lesson fail?', a: 'Usually a weak connection or the AI being busy. Tap Retry on the step that failed; earlier steps are kept. If the very first step fails, that lesson is given back automatically: it doesn\u2019t count toward your free lessons or your pass. Retrying it counts as a new try.' },
  { q: 'What happens to my questions?', a: 'Your question is sent to the AI service that writes the lesson, and the narration to a voice service. Finished lessons are saved to the library, except sensitive topics, which stay private. Your name and account are never shown on a lesson.' },
  { q: 'Can I get a refund?', a: 'A lesson that fails on its first step is given back automatically. Payments for a pass aren\u2019t refunded automatically. If a payment went wrong, message us on WhatsApp with the time and amount and we\u2019ll look into it.' },
  { q: 'What does Creide keep about me?', a: 'Your Google name, email and photo, the lessons you make, the questions you ask, your payments and the MoMo number you paid with, and a scrambled ID for your phone and network so free lessons stay fair. The app owner can see these to run Creide. Nothing is sold. Questions go to the AI and voice services that make the lesson.' },
  { q: 'Does it work offline?', a: 'Lessons you have watched are saved on your phone and usually replay without data, unless your phone clears its storage. New lessons and questions need a connection.' },
];

/** The help sheet: how it works, FAQ, and WhatsApp. Mounted once in the layout. */
export function HelpSheet() {
  const { config } = useApp();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [faq, setFaq] = useState<number | null>(null);
  const [how, setHow] = useState(false);
  useEffect(() => {
    const h = () => { setOpen(true); setFaq(null); setHow(false); };
    window.addEventListener('chalk:help', h);
    return () => window.removeEventListener('chalk:help', h);
  }, []);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open]);
  useEffect(() => setOpen(false), [path]);
  if (!open) return null;
  return (
    <>
      <div className="scrim" onClick={() => setOpen(false)} />
      <div className="sheet help" role="dialog" aria-label="Help">
        <div className="grab" />
        <ul className="faq how">
          <li>
            <h3 className="hand"><button aria-expanded={how} onClick={() => setHow(!how)}><span>How it works</span><Icon name={how ? 'close' : 'plus'} /></button></h3>
            {how && (
              <ul className="guide">
                {GUIDE.map((g) => (
                  <li key={g.title}><span className="ic"><Icon name={g.icon} /></span><div><b>{g.title}</b><span>{g.text}</span></div></li>
                ))}
              </ul>
            )}
          </li>
        </ul>
        <h3 className="hand">Questions</h3>
        <ul className="faq">
          {FAQ.map((f) => ({ ...f, a: f.a.replace('{free} every day', perDay(config?.signupFree ?? 2)).replace('{cap}', perDayCap(config?.fairUseDay)).replace('{asks}', String(config?.asksPerLesson ?? 10)).replace('{asks4}', String((config?.asksPerLesson ?? 10) * 4)) })).map((f, i) => (
            <li key={f.q}>
              <button aria-expanded={faq === i} onClick={() => setFaq(faq === i ? null : i)}><span>{f.q}</span><Icon name={faq === i ? 'close' : 'plus'} /></button>
              {faq === i && <p>{f.a}</p>}
            </li>
          ))}
        </ul>
        <h3 className="hand">Send feedback</h3>
        <HelpFeedback />
        <div className="help-foot">
          <span><a className="lk" href="/help">Support articles</a> · <a className="lk" href="/privacy">Privacy</a> · <a className="lk" href="/terms">Terms</a> · <a className="lk" href="/refunds">Refunds</a></span>
          {config?.help && (
            <a className="wa-ic" href={`/api/help/whatsapp?screen=${encodeURIComponent(path)}`} aria-label="Chat on WhatsApp">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.6-.3z" /></svg>
            </a>
          )}
        </div>
      </div>
    </>
  );
}
