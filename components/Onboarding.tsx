'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import type { ClientConfig } from '@/lib/types';
import type { Me } from '@/lib/client/app';
import { startListening, type Listening } from '@/lib/client/mic';
import { unlockAudio } from '@/lib/player/voice';
import { STUDIES, studyById } from '@/lib/study';
import { refillIn } from '@/lib/client/refill';

/*
 * Three short screens after the first sign-in: everyone gets stuck, what are you studying,
 * and what's one thing you never understood. The last one starts their first lesson.
 * Images live in public/onboarding/ so they can be swapped by replacing the files.
 */

const IMAGES = ['/onboarding/stuck.webp', '/onboarding/studying.webp', '/onboarding/thinking.webp'];

/** Remember that onboarding is done (server for accounts, this device in local mode). */
async function save(study: string | null, local: boolean) {
  try {
    localStorage.setItem('chalk_onboarded', '1');
    if (study) localStorage.setItem('chalk_study', study);
  } catch { /* private mode */ }
  if (local) return;
  await fetch('/api/onboarding', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ study }) }).catch(() => {});
}

export function Onboarding({ me, config, onDone, initialQuery = '' }: { me: Me | null; config: ClientConfig | null; onDone: (startedLesson: boolean, navigated: boolean) => void; initialQuery?: string }) {
  const router = useRouter();
  // Preview a screen directly: /welcome?preview=1&step=2
  const [step, setStep] = useState(() => {
    if (typeof window === 'undefined') return 0;
    const q = new URLSearchParams(window.location.search);
    const n = Number(q.get('step'));
    return q.get('preview') === '1' && n >= 0 && n <= 2 ? Math.floor(n) : 0;
  });
  const [study, setStudy] = useState<string | null>(me?.study ?? null);
  const [text, setText] = useState(initialQuery);
  const [listening, setListening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const lis = useRef<Listening | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const local = config?.mode !== 'full';
  // Owner preview from Admin: walk the screens, save nothing, start nothing.
  const preview = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('preview') === '1';

  // fetch the next screens' pictures in the background
  useEffect(() => { IMAGES.slice(1).forEach((src) => { const i = new Image(); i.decoding = 'async'; i.src = src; }); }, []);
  useEffect(() => { if (step === 2) setTimeout(() => input.current?.focus({ preventScroll: true }), 350); }, [step]);
  useEffect(() => () => { lis.current?.stop().catch(() => {}); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') skip(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  async function skip() {
    if (preview) { router.replace('/admin'); return; }
    await save(study, local);
    onDone(false, false);
  }

  async function teach(q: string) {
    q = q.trim();
    if (preview) { router.replace('/admin'); return; }
    if (q.length < 3) { setErr('Type or say what you want to understand.'); input.current?.focus(); return; }
    if (config && !config.ai) { setErr('New lessons aren’t available right now. You can still watch the library.'); return; }
    setBusy(true);
    setErr('');
    unlockAudio();
    await save(study, local);
    try {
      const r = await fetch('/api/lessons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q }) });
      const j = await r.json().catch(() => ({ error: `The server had a problem (error ${r.status}).` }));
      if (r.status === 402) { onDone(false, true); router.push('/credits?wall=1'); return; }
      if (r.status === 401) { onDone(false, true); router.push('/login?next=' + encodeURIComponent('/?q=' + q)); return; }
      if (!r.ok) { setErr(j.error || 'Could not start that lesson.'); setBusy(false); return; }
      onDone(true, true);
      router.push(`/l/${j.id}?live=1`);
    } catch {
      setErr("Can't reach the server. Check your connection and try again.");
      setBusy(false);
    }
  }

  async function mic() {
    if (text.trim() && !listening) { teach(text); return; }
    if (listening) {
      const l = lis.current;
      lis.current = null;
      setListening(false);
      try {
        const t = (await l?.stop()) || '';
        if (t) setText(t); else setErr("Didn't catch that. Try again or type it.");
      } catch (e) { setErr(e instanceof Error ? e.message : "Didn't catch that."); }
      return;
    }
    unlockAudio();
    const l = startListening(!!config?.stt, (t) => setText(t));
    if (!l) { setErr('Voice input is not available here. Type instead.'); input.current?.focus(); return; }
    setErr('');
    lis.current = l;
    setListening(true);
  }

  const free = me?.freeLessons ?? 0;
  // Free lessons are a daily allowance per phone: accounts on the same phone share it.
  const needsPlan = !local && !!me?.signedIn && !me.unlimited && !me.pass && free <= 0 && (me.credits ?? 0) <= 0;
  const examples = (studyById(study) ?? STUDIES[STUDIES.length - 1]).examples;

  return (
    <div className="onb" role="dialog" aria-modal="true" aria-label="Welcome to Creide">
      <div className="onb-in">
        <div className="onb-top">
          <button className="onb-back" aria-label="Back" onClick={() => setStep((s) => Math.max(0, s - 1))} style={{ visibility: step > 0 ? 'visible' : 'hidden' }}>
            <Icon name="back" />
          </button>
          <div className="onb-dots" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i === step ? 'on' : ''} />)}</div>
          <button className="onb-skip" onClick={skip} disabled={busy}>Skip</button>
        </div>

        {step === 0 && (
          <section className="onb-s" key="s0">
            <h1><span>Everyone gets stuck.</span><b>Then someone shows you, and it clicks.</b></h1>
            <p className="onb-sub">Ask anything. Creide talks you through it while it draws, one step at a time.</p>
            <div className="onb-art photo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={IMAGES[0]} alt="" decoding="async" fetchPriority="high" />
            </div>
            <button className="onb-go" onClick={() => setStep(1)}>Continue</button>
          </section>
        )}

        {step === 1 && (
          <section className="onb-s" key="s1">
            <h1><span>Let&rsquo;s make it yours.</span><b>What are you studying?</b></h1>
            <div className="onb-chips" role="radiogroup" aria-label="What you study">
              {STUDIES.map((s) => (
                <button key={s.id} role="radio" aria-checked={study === s.id} className={study === s.id ? 'sel' : ''} onClick={() => setStudy(study === s.id ? null : s.id)}>{s.label}</button>
              ))}
            </div>
            <div className="onb-art line">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={IMAGES[1]} alt="" decoding="async" loading="lazy" />
            </div>
            <button className="onb-go" onClick={() => setStep(2)}>Continue</button>
          </section>
        )}

        {step === 2 && (
          <section className="onb-s" key="s2">
            <h1><span>{local || me?.unlimited ? 'Let’s start.' : free > 0 ? 'Today’s lessons are on us.' : 'Let’s start.'}</span><b>What&rsquo;s one thing you&rsquo;ve never really understood?</b></h1>
            <div className="onb-art line small">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={IMAGES[2]} alt="" decoding="async" loading="lazy" />
            </div>
            <div className="onb-ex">
              {examples.map((x) => <button key={x} onClick={() => { setText(x); setErr(''); }}>{x}</button>)}
            </div>
            <form className="ask onb-ask" onSubmit={(e) => { e.preventDefault(); teach(text); }}>
              <textarea
                ref={input} rows={1} value={text} placeholder={listening ? 'Listening…' : 'Type or say it'} aria-label="What you want to understand" maxLength={300}
                onChange={(e) => { setText(e.target.value); setErr(''); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); teach(text); } }}
              />
              <button type="button" className={'round silver' + (listening ? ' live' : '')} aria-label={listening ? 'Stop listening' : 'Speak'} onClick={mic} disabled={busy}>
                <Icon name="mic" />
              </button>
            </form>
            <p className="onb-err" aria-live="polite">{err || (needsPlan ? `Today's free lessons on this phone are used. They refill ${refillIn()}, or a pass starts this one now. Library lessons stay free.` : '')}</p>
            <button className="onb-go" onClick={() => teach(text)} disabled={busy}>
              {busy ? <>Starting <span className="dots"><i /><i /><i /></span></> : needsPlan ? 'Teach me (see plans)' : 'Teach me'}
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
