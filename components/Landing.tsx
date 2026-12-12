'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { Icon } from './Icon';
import { Plans } from './Plans';
import { openHelp } from './Help';

const STEPS: { n: string; title: string; text: string }[] = [
  { n: '1', title: 'Ask', text: 'Type or say what you’re stuck on. A formula, a process, a whole topic.' },
  { n: '2', title: 'Watch it draw', text: 'The answer appears on the board as it\u2019s explained, one short step at a time, in a voice you can pause.' },
  { n: '3', title: 'Ask about any part', text: 'Tap or circle anything on the board, or type a question. The lesson pauses and explains.' },
];

const FAQ: { q: string; a: string }[] = [
  { q: 'What can I ask?', a: 'Anything you want explained. Any subject. It shines wherever seeing it drawn makes the difference, from maths and science to how something works.' },
  { q: 'Is it free?', a: 'Your first lessons are free when you sign up. A new lesson is one Chalk builds just for you. After that, pick a pass for unlimited new lessons, or Starter for a few. Lessons already in the library are always free to watch.' },
  { q: 'Does a pass renew by itself?', a: 'No. A pass is one MoMo payment for a set number of days, and it simply ends. Buying another adds the days on top. Starter lessons never expire.' },
  { q: 'How do I pay?', a: 'Mobile money: MTN MoMo, Telecel Cash or AT Money. You approve the payment on your phone.' },
];

/** The demo video: loads only when it scrolls into view, plays muted and loops. */
function Demo() {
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
    <div className="ld-demo">
      <video ref={ref} src={src} poster="/landing/demo-poster.jpg" muted loop playsInline preload="none" aria-label="A Chalk lesson on Thevenin's theorem" />
    </div>
  );
}

/** What signed-out visitors see at "/". */
export function Landing() {
  const { config, me, supabase } = useApp();
  const [busy, setBusy] = useState(false);
  const [faq, setFaq] = useState<number | null>(null);
  const free = me?.freeLessons ?? 2;
  const plans = config?.plans || [];

  async function tryIt() {
    // Local mode has no accounts: go straight to asking.
    if (config && config.mode !== 'full') { localStorage.setItem('chalk_local_in', '1'); location.href = '/?new=1'; return; }
    const sb = supabase();
    if (!sb) { location.href = '/login'; return; }
    setBusy(true);
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=/`, queryParams: { prompt: 'select_account' } },
    });
    if (error) { setBusy(false); location.href = '/login?err=' + encodeURIComponent(error.message); }
  }
  const cta = (label = 'Try it free') => (
    <button className="btn pri ld-cta" onClick={tryIt} disabled={busy}>{busy ? 'One moment…' : label}</button>
  );

  return (
    <main className="landing">
      <header className="ld-top">
        <span className="mark">chalk</span>
      </header>

      <div className="ld-heroWrap">
      <section className="ld-hero">
        <p className="ld-kicker">Read it three times and still don’t get it?</p>
        <h1>Ask anything.<br /><span>Watch the answer.</span></h1>
        <p className="ld-sub">Chalk draws the answer on a board while it talks you through it, step by step. Stop it anytime and ask about any part.</p>
        {cta()}
        <Link className="ld-ghost" href="/l/demo">Watch a lesson first</Link>
      </section>

      <Demo />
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
        <p className="ld-free">Your first {free} lesson{free === 1 ? '' : 's'} free. Then pick what fits.</p>
        {plans.length > 0 && <Plans plans={plans} />}
        <p className="ld-note">Unlimited means as many lessons made for you as you like, plus questions and rewatches. Library lessons are always free. Passes are one MoMo payment and never renew by themselves.</p>
      </section>

      <div className="ld-two">
      <section className="ld-sec">
        <h2>Questions</h2>
        <ul className="faq">
          {FAQ.map((f, i) => (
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

      <footer className="ld-foot">
        <span className="mark">chalk</span>
        <button onClick={openHelp}>Help</button>
        <Link href="/library">Library</Link>
      </footer>
    </main>
  );
}
