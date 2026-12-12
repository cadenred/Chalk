'use client';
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
  if (corner && path.startsWith('/l/')) return null;
  return (
    <button className={'round helpbtn' + (corner ? ' corner' : '')} aria-label="Help" onClick={openHelp}>
      <Icon name="help" />
    </button>
  );
}

const GUIDE: { icon: string; title: string; text: string }[] = [
  { icon: 'mic', title: 'Ask out loud', text: 'Hold the mic, speak, let go. The lesson pauses and answers on the board.' },
  { icon: 'keyboard', title: 'Or type it', text: 'Tap the keyboard button to type a question instead.' },
  { icon: 'lesson', title: 'Tap or circle', text: 'Tap anything drawn, or circle it, to hear how it came up.' },
  { icon: 'replay', title: 'Simpler', text: 'Hear the current step again in plainer words.' },
  { icon: 'next', title: 'Move around', text: 'Tap the progress dashes, drag along them, or double-tap the sides of the board to skip 10 seconds.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'How does paying work?', a: 'A new lesson is one Chalk builds just for you. You get {free} every day, refilled at midnight. Want more? A pass gives you {cap} for a set time: a day (24 hours from when you pay), a week, a month or 3 months. You pay once with MoMo and nothing renews. Lessons already in the library are always free to watch, and questions during a lesson are included.' },
  { q: 'Why did a lesson fail?', a: 'Usually a weak connection or the AI being busy. Tap Retry on the step that failed; earlier steps are kept. If the very first step fails, the lesson is refunded automatically.' },
  { q: 'What happens to my questions?', a: 'Your question is sent to our AI provider to write the lesson. Finished lessons join the shared library so others can watch them. Your name and account are never shown on a lesson.' },
  { q: 'Can I get a refund?', a: 'Lessons that fail to start are refunded to your balance on their own. For payment problems, message us on WhatsApp with the time and amount and we will sort it out.' },
  { q: 'What does Chalk keep about me?', a: 'Your Google name, email and photo, the lessons you make, the questions you ask, and your payments. The app owner can see these to run Chalk. Nothing is sold or shared.' },
  { q: 'Does it work offline?', a: 'Lessons you have watched are kept on your phone and replay without data. New lessons and questions need a connection.' },
];

/** The help sheet: how it works, FAQ, and WhatsApp. Mounted once in the layout. */
export function HelpSheet() {
  const { config } = useApp();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [faq, setFaq] = useState<number | null>(null);
  useEffect(() => {
    const h = () => { setOpen(true); setFaq(null); };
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
        <h3 className="hand">How it works</h3>
        <ul className="guide">
          {GUIDE.map((g) => (
            <li key={g.title}><span className="ic"><Icon name={g.icon} /></span><div><b>{g.title}</b><span>{g.text}</span></div></li>
          ))}
        </ul>
        <h3 className="hand">Questions</h3>
        <ul className="faq">
          {FAQ.map((f) => ({ ...f, a: f.a.replace('{free} every day', perDay(config?.signupFree ?? 2)).replace('{cap}', perDayCap(config?.fairUseDay)) })).map((f, i) => (
            <li key={f.q}>
              <button aria-expanded={faq === i} onClick={() => setFaq(faq === i ? null : i)}><span>{f.q}</span><Icon name={faq === i ? 'close' : 'plus'} /></button>
              {faq === i && <p>{f.a}</p>}
            </li>
          ))}
        </ul>
        {config?.help && (
          <a className="btn pri wa" href={`/api/help/whatsapp?screen=${encodeURIComponent(path)}`}>Talk to us on WhatsApp</a>
        )}
      </div>
    </>
  );
}
