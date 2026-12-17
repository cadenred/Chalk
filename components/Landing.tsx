'use client';
import Link from 'next/link';
import { LogoTile } from './Logo';
import { useEffect, useRef, useState } from 'react';
import { mark } from '@/lib/client/funnel';
import { useApp } from '@/lib/client/app';
import { Icon } from './Icon';
import { Plans } from './Plans';
import { openHelp } from './Help';
import { perDay } from '@/lib/client/refill';
import { perDayCap } from '@/lib/plans';

const STEPS: { n: string; title: string; text: string }[] = [
  { n: '1', title: 'Ask', text: 'Type or say what you’re stuck on. A formula, a process, a whole topic.' },
  { n: '2', title: 'Watch it draw', text: 'The answer appears on the board as it\u2019s explained, one short step at a time, in a voice you can pause.' },
  { n: '3', title: 'Ask about any part', text: 'Tap or circle anything on the board, or type a question. The lesson pauses and explains.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'What can I ask?', a: 'Anything you want explained. Any subject. It shines wherever seeing it drawn makes the difference, from maths and science to how something works.' },
  { q: 'Is it free?', a: 'Yes. {you} get {free} every day, refilled at midnight. A new lesson is one Creide builds just for you. Want more? Pick a pass for {cap}, from a Day Pass (24 hours) to 3 months. Lessons already in the library are always free to watch.' },
  { q: 'Does a pass renew by itself?', a: 'No. A pass is one MoMo payment for a set number of days, and it simply ends. Buying another adds the time on top.' },
  { q: 'How do I pay?', a: 'Mobile money: MTN MoMo, Telecel Cash or AT Money. You approve the payment on your phone.' },
];

/** The demo video: loads only when it scrolls into view, plays muted and loops. */
function Demo({ onTap }: { onTap: () => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState<string | undefined>(undefined);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSrc('/landing/demo.mp4'); v.play().catch(() => {}); } else v.pause();
    }, { rootMargin: '200px' });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (src) ref.current?.play().catch(() => {}); }, [src]);
  return (
    <div className="ld-demo" role="button" tabIndex={0} aria-label="About this demo" onClick={onTap} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } }} style={{ cursor: 'pointer' }}>
      <video ref={ref} src={src} poster="/landing/demo-poster.jpg" muted loop playsInline preload="none" aria-label="A Creide lesson on Thevenin's theorem" />
    </div>
  );
}

/** What signed-out visitors see at "/". */
export function Landing() {
  const { config } = useApp();
  const [busy, setBusy] = useState(false);
  const [faq, setFaq] = useState<number | null>(null);
  const [demoNote, setDemoNote] = useState(false);
  const free = config?.signupFree ?? 2;
  const plans = config?.plans || [];

  // Straight to the search bar. The first lesson needs no sign-in (guest mode); sign-in comes after.
  useEffect(() => { mark('landing'); }, []);
  function tryIt() {
    mark('try');
    setBusy(true);
    try { localStorage.setItem('chalk_local_in', '1'); } catch { /* private mode */ }
    location.href = '/?new=1';
  }
  const cta = (label = 'Try it free') => (
    <button className="btn pri ld-cta" onClick={tryIt} disabled={busy}>{busy ? 'One moment…' : label}</button>
  );

  return (
    <main className="landing">
      <header className="ld-top">
        <span className="brand-row"><LogoTile size={36} /><span className="mark">creide</span></span>
        <a className="ld-signin" href="/login">Sign in</a>
      </header>

      <div className="ld-heroWrap">
      <section className="ld-hero">
        <p className="ld-kicker">Read it three times and still don’t get it?</p>
        <h1>Ask anything.<br /><span>Watch the answer.</span></h1>
        <p className="ld-sub">Creide draws the answer on a board while it talks you through it, step by step. Stop it anytime and ask about any part.</p>
        {cta()}
        <Link className="ld-ghost" href="/l/demo">Watch a lesson first</Link>
      </section>

      <Demo onTap={() => setDemoNote(true)} />
      </div>

      <section className="ld-sec">
        <h2>How it works</h2>
        <ol className="ld-steps">
          {STEPS.map((s) => (
            <li key={s.n}><span className="n">{s.n}</span><div><b>{s.title}</b><p>{s.text}</p></div></li>
          ))}
        </ol>
      </section>

      <section className="ld-sec ld-price">
        <h2>Pricing</h2>
        <p className="ld-free">{free} free lesson{free === 1 ? '' : 's'} every day. Want more? Pick what fits.</p>
        {plans.length > 0 && <Plans plans={plans} />}
        <p className="ld-note">Every pass gives you {perDayCap(config?.fairUseDay)}, plus questions during lessons and rewatches. Library lessons are always free. Passes are one MoMo payment and never renew by themselves.</p>
      </section>

      <div className="ld-two">
      <section className="ld-sec">
        <h2>Questions</h2>
        <ul className="faq">
          {FAQ.map((f) => ({ ...f, a: f.a.replace('{free} every day', perDay(config?.signupFree ?? 2)).replace('{cap}', perDayCap(config?.fairUseDay)).replace('{you}', config?.guest ? 'Try your first lesson without signing in. With a Google account, you' : 'You') })).map((f, i) => (
            <li key={f.q}>
              <button aria-expanded={faq === i} onClick={() => setFaq(faq === i ? null : i)}><span>{f.q}</span><Icon name={faq === i ? 'close' : 'plus'} /></button>
              {faq === i && <p>{f.a}</p>}
            </li>
          ))}
        </ul>
      </section>
      </div>

      <section className="ld-end">
        <h2>What are you stuck on?</h2>
        {cta('Ask your first question')}
      </section>

      {demoNote && (
        <>
          <div className="scrim" onClick={() => setDemoNote(false)} />
          <div className="sheet" role="dialog" aria-modal="true" aria-label="You're watching a demo">
            <div className="grab" />
            <h3 className="hand">You&rsquo;re watching a demo!</h3>
            <p className="muted">This video demonstrates how Creide works. The lesson shown here isn&rsquo;t interactive. Experience it yourself with a real interactive lesson.</p>
            <div className="row">
              <button className="btn" onClick={() => setDemoNote(false)}>Maybe later</button>
              <button className="btn pri" onClick={tryIt} disabled={busy}>{busy ? 'One moment…' : 'Try Creide yourself'}</button>
            </div>
          </div>
        </>
      )}

      <footer className="ld-foot" style={{ flexWrap: 'wrap' }}>
        <span className="brand-row"><LogoTile size={30} /><span className="mark">creide</span><span className="formerly">formerly Chalk</span></span>
        <button onClick={openHelp}>Help</button>
        <Link href="/library">Library</Link>
        <Link href="/help">Support</Link>
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </footer>
    </main>
  );
}
