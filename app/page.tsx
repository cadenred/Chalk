'use client';
import { mark } from '@/lib/client/funnel';
import { RenameNotice } from '@/components/RenameNotice';
import { Brand } from '@/components/Logo';
import { NetError, OFFLINE_MSG, fetchT, isOffline } from '@/lib/client/net';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { Landing } from '@/components/Landing';
import { useApp } from '@/lib/client/app';
import { startListening, type Listening } from '@/lib/client/mic';
import { MicBar } from '@/components/MicBar';
import { unlockAudio } from '@/lib/player/voice';
import { GoogleG } from '@/components/GoogleG';
import { AgreeLine } from '@/components/LegalPage';
import { refillIn } from '@/lib/client/refill';
import { googleSignIn } from '@/lib/client/signin';
import { turnstileCheck, type CheckFail } from '@/lib/client/turnstile';
import { PassLapseSheet } from '@/components/Feedback';
import { loadSnap, patchSnap, readPhoto, saveSnap, solveAll, stopSolveAll, type SnapSet } from '@/lib/client/snap';

interface Clarify { question: string; options: { label: string; query: string }[] }

interface Hit { same?: boolean; id: string; title: string; query?: string; score?: number }

function Home() {
  const { config, me, refreshMe, toast, supabase } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [hit, setHit] = useState<Hit | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [pvMic, setPvMic] = useState(false); // owner preview of the listening bar
  const [sheet, setSheet] = useState<{ text: string; clarify?: Clarify; guest?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [signIn, setSignIn] = useState<string | null>(null); // the question waiting for sign-in
  const [signWhy, setSignWhy] = useState<string | null>(null); // why a guest lesson couldn't start, in plain words
  const [gBusy, setGBusy] = useState(false);
  const [checkFailed, setCheckFailed] = useState<string | null>(null); // the question, while the safety-check help sheet is open
  const ta = useRef<HTMLTextAreaElement>(null);
  const lis = useRef<Listening | null>(null);
  // snap a question: a photo is read for its questions, which are listed so the student opens one at a time
  const pick = useRef<HTMLInputElement>(null); // choose from the gallery
  const shoot = useRef<HTMLInputElement>(null); // take a new photo
  const [source, setSource] = useState(false);
  const [snap, setSnap] = useState<SnapSet | null>(null);
  const [snapState, setSnapState] = useState<null | 'reading' | 'list' | 'none' | 'error'>(null);
  const [snapMsg, setSnapMsg] = useState('');

  useEffect(() => { if (sp.get('new') || sp.get('q')) ta.current?.focus(); }, [sp]);
  // back from a worked question: show the list again
  useEffect(() => {
    if (sp.get('snap') !== '1') return;
    const s = loadSnap();
    if (s?.questions.length) { setSnap(s); setSnapState('list'); }
  }, [sp]);
  // while "Solve all" works in the background, keep the list's ticks fresh
  useEffect(() => {
    if (snapState !== 'list') return;
    const t = setInterval(() => { const s = loadSnap(); if (s) setSnap({ ...s }); }, 1500);
    return () => clearInterval(t);
  }, [snapState]);

  async function snapPhoto(file: File | undefined) {
    if (!file) return;
    if (isOffline()) { toast(OFFLINE_MSG); return; }
    if (config && !config.ai) { toast('New lessons aren\u2019t available right now. The library still works.'); return; }
    if (config?.mode === 'full') {
      const m = me ?? (await refreshMe());
      if (!m?.signedIn && !(config.guest && (m?.guestLeft ?? 0) > 0)) { setSignWhy(null); setSignIn('Snap a question'); return; }
    }
    setSnapState('reading');
    try {
      const image = await readPhoto(file);
      const r = await fetchT('/api/snap', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ image }) }, 60000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setSnapMsg(j.error || 'Creide couldn\u2019t read that photo. Try again.'); setSnapState('error'); return; }
      const questions = (j.questions ?? []) as SnapSet['questions'];
      if (!questions.length) { setSnapState('none'); return; }
      const s: SnapSet = { questions, lessons: {}, done: [] };
      saveSnap(s); setSnap(s);
      if (questions.length === 1) { setSnapState(null); openSnap(0, s); return; }
      setSnapState('list');
    } catch (e) {
      setSnapMsg(e instanceof NetError ? e.message : 'Creide couldn\u2019t read that photo. Try another.');
      setSnapState('error');
    }
  }
  async function openSnap(i: number, s0?: SnapSet) {
    const s = s0 ?? snap ?? loadSnap();
    if (!s) return;
    const existing = s.lessons[i];
    if (existing) { router.push(`/l/${existing}?live=1`); return; }
    const guest = config?.mode === 'full' && !me?.signedIn;
    setBusy(true);
    try {
      if (guest) {
        const why = await guestLogin();
        if (why === CHECK_FAILED) { setSnapState(null); setCheckFailed(s.questions[i].text.slice(0, 200)); return; }
        if (why) { setSnapState(null); setSignWhy(why); setSignIn(s.questions[i].text.slice(0, 200)); return; }
      }
      unlockAudio();
      const r = await fetchT('/api/lessons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: s.questions[i].text, solve: true }) }, 25000);
      const j = await r.json().catch(() => ({ error: `The server had a problem (error ${r.status}).` }));
      if (j.code === 'guest_limit') { refreshMe(); setSnapState(null); setSignWhy(j.why || null); setSignIn(s.questions[i].text.slice(0, 200)); return; }
      if (r.status === 402) { router.push('/credits?wall=1'); return; }
      if (r.status === 401) { router.push('/login'); return; }
      if (!r.ok) { toast(j.error || 'Could not start that question.'); return; }
      refreshMe();
      mark('start', { lesson: j.id });
      const upd = patchSnap((x) => { x.lessons[i] = j.id; });
      if (upd) setSnap({ ...upd });
      try { sessionStorage.setItem('chalk_t0_' + j.id, String(Date.now())); } catch { /* ignore */ }
      router.push(`/l/${j.id}?live=1`);
    } catch (e) {
      toast(e instanceof NetError ? e.message : "Can't reach the server. Check your connection and try again.");
    } finally { setBusy(false); }
  }


  // grow the textarea
  const grow = () => {
    const t = ta.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = Math.max(24, Math.min(168, t.scrollHeight)) + 'px';
  };
  useEffect(grow, [q]);
  useEffect(() => { const f = () => grow(); window.addEventListener('resize', f); document.fonts?.ready.then(f).catch(() => {}); return () => window.removeEventListener('resize', f); }, []);

  // "already in the library" check while typing
  useEffect(() => {
    const text = q.trim();
    if (text.length < 4) { setHit(null); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch('/api/lessons?q=' + encodeURIComponent(text), { signal: ctl.signal }).then((r) => r.json()).then((j) => {
        const top = (j.items as Hit[] | undefined)?.[0];
        setHit(top && (top.score ?? 0) >= 0.5 ? { ...top, same: sameLesson(text, top) } as Hit : null);
      }).catch(() => {});
    }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  async function ask(text: string) {
    text = text.trim();
    if (!text) { ta.current?.focus(); return; }
    if (config && !config.ai) { toast('New lessons aren’t available right now. The library still works.'); return; }
    if (config?.mode === 'full') {
      const m = me ?? (await refreshMe());
      if (!m?.signedIn) {
        // Guest mode: one new lesson per phone per day without signing in. After that, sign in right here.
        if (config.guest && (m?.guestLeft ?? 0) > 0) { setSheet({ text, guest: true }); return; }
        setSignWhy(config.guest && !m?.guest ? 'This phone has already had its free lesson today.' : null);
        setSignIn(text); return;
      }
      // Show the confirm sheet now; the meaning check runs while it's open.
      setSheet({ text });
      intent(text).then((c) => { if (c) setSheet((s) => (s && s.text === text ? { text, clarify: c } : s)); });
      return;
    }
    setBusy(true);
    const c = await intent(text);
    setBusy(false);
    if (c) { setSheet({ text, clarify: c }); return; }
    start(text);
  }

  // Google sign-in for the question they just typed. The question survives the trip to Google
  // in the return address and in sessionStorage; new accounts see onboarding with it filled in.
  async function google(text: string) {
    const sb = supabase();
    if (!sb) { router.push('/login?next=' + encodeURIComponent(text ? '/?q=' + text : '/')); return; }
    setGBusy(true);
    try { if (text) sessionStorage.setItem('chalk_pending_q', text); } catch { /* ignore */ }
    // "Log in" (no question) comes back to Home; new accounts still go through onboarding first.
    const next = text ? '/?go=1&q=' + encodeURIComponent(text) : '/';
    const error = await googleSignIn(sb, next, !!me?.guest);
    if (error) { setGBusy(false); toast(error); }
  }

  // Back from sign-in as a returning account: carry straight on with the question they asked.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !me?.signedIn || me.onboard || !config) return;
    const go = sp.get('go') === '1';
    let text = sp.get('q') || '';
    if (!text) { try { text = sessionStorage.getItem('chalk_pending_q') || ''; } catch { /* ignore */ } }
    if (!text || (!go && !sp.get('q'))) return;
    resumed.current = true;
    try { sessionStorage.removeItem('chalk_pending_q'); } catch { /* ignore */ }
    setQ(text);
    if (go) { router.replace('/?q=' + encodeURIComponent(text)); ask(text); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, config, sp]);

  async function intent(text: string): Promise<Clarify | null> {
    try {
      const r = await fetchT('/api/intent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: text }) });
      const j = await r.json();
      return j.clarify ?? null;
    } catch { return null; }
  }

  // Tell the owner (Admin, Feedback) that a guest start failed the quick safety check. Browser family only, no personal data.
  function logCheckFail(reason: CheckFail | 'rejected' | 'other', code?: string) {
    try { fetch('/api/guest/fail', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reason, code, retried: true }), keepalive: true }).catch(() => {}); } catch { /* ignore */ }
  }

  // A guest's first lesson: make a private guest login first (silently; an invisible bot check if it's set up).
  // The check is tried twice before giving up. Returns null when it worked, CHECK_FAILED when the check
  // failed (the help sheet opens), otherwise the reason in plain words.
  async function guestLogin(): Promise<string | null> {
    if (me?.guest) return null;
    const sb = supabase();
    if (!sb) return 'Creide couldn\u2019t start a guest lesson here.';
    if (!navigator.onLine) return 'You\u2019re offline. Connect to start a lesson.';
    const key = config?.turnstileKey;
    for (let attempt = 0; attempt < 2; attempt++) {
      let captchaToken: string | null = null;
      if (key) {
        const r = await turnstileCheck(key);
        if (r.token === null) {
          if (attempt === 0 && r.why !== 'load' && r.why !== 'unsupported') continue; // one automatic retry
          logCheckFail(r.why, r.code);
          return CHECK_FAILED;
        }
        captchaToken = r.token;
      }
      const { error } = await sb.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
      if (!error) return null;
      console.warn('[chalk] guest', error.status, error.message);
      const m = error.message || '';
      if (/captcha/i.test(m)) {
        if (attempt === 0) continue;
        logCheckFail('rejected');
        return CHECK_FAILED;
      }
      if (error.status === 429 || /rate limit|too many/i.test(m)) return 'A lot of people are trying Creide on your network right now.';
      if (/anonymous.*(disabled|not enabled)/i.test(m)) return 'Trying without signing in is switched off right now.';
      logCheckFail('other', String(error.status || '').slice(0, 20));
      return `Couldn\u2019t start a guest lesson (${m.slice(0, 80) || 'error ' + error.status}).`;
    }
    return CHECK_FAILED;
  }

  async function start(text: string) {
    if (isOffline()) { toast(OFFLINE_MSG + ' Lessons you\u2019ve watched still play from My lessons and the Library.'); return; }
    setBusy(true);
    unlockAudio();
    try {
      if (sheet?.guest) {
        const why = await guestLogin();
        if (why === CHECK_FAILED) {
          try { sessionStorage.setItem('chalk_pending_q', text); } catch { /* ignore */ }
          setSheet(null); setCheckFailed(text); return;
        }
        if (why) { setSheet(null); setSignWhy(why); setSignIn(text); return; }
      }
      const t0 = Date.now();
      const r = await fetchT('/api/lessons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: text }) }, 25000);
      const j = await r.json().catch(() => ({ error: `The server had a problem (error ${r.status}).` }));
      if (j.code === 'guest_limit') { refreshMe(); setSignWhy(j.why || null); setSignIn(text); return; }
      if (r.status === 402) { router.push('/credits?wall=1'); return; }
      if (r.status === 401) { router.push('/login?next=' + encodeURIComponent('/?q=' + text)); return; }
      if (!r.ok) { toast(j.error || 'Could not start that lesson.'); return; }
      refreshMe();
      mark('start', { lesson: j.id });
      try { sessionStorage.setItem('chalk_t0_' + j.id, String(t0)); } catch { /* ignore */ }
      router.push(`/l/${j.id}?live=1`);
    } catch (e) {
      toast(e instanceof NetError ? e.message : "Can't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
      setSheet(null);
    }
  }

  async function mic() {
    if (!listening && q.trim()) { ask(q); return; }
    if (listening) {
      const l = lis.current;
      lis.current = null;
      setListening(false);
      try {
        const text = (await l?.stop()) || '';
        if (text) { setQ(text); setTimeout(() => ask(text), 400); } else toast("Didn't catch that.");
      } catch (e) { toast(e instanceof Error ? e.message : "Didn't catch that."); }
      return;
    }
    unlockAudio();
    const l = startListening(!!config?.stt, (t) => setQ(t));
    if (!l) { toast(window.isSecureContext === false ? 'The mic needs a secure link. Type instead.' : 'Voice input is not available in this browser. Type instead.'); ta.current?.focus(); return; }
    lis.current = l;
    setListening(true);
  }

  // Signed-out visitors see the landing page; signed-in users get the search. Wait until we know which.
  // ?landing=1 previews it while signed in. In local mode (no accounts) it shows until "Try it free" is tapped once.
  const wantsAsk = !!(sp.get('q') || sp.get('new') || sp.get('snap'));
  // Owner previews from Admin: sign-in sheet, a guest who couldn't start, the daily cap message.
  useEffect(() => {
    if (!me?.unlimited) return;
    const pv = sp.get('pv');
    if (pv === 'signin' || pv === 'guestfail') { setSignWhy(pv === 'guestfail' ? 'This phone has already had its free lesson today.' : null); setSignIn('How does a transistor work?'); }
    if (pv === 'mic') setPvMic(true);
    if (pv === 'cap') toast(`You've made ${config?.fairUseDay ?? 10} lessons today. More tomorrow, and the library is always free.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.unlimited]);
  // The search bar stays put when the keyboard opens: Home keeps the height it had before the keyboard,
  // so the bar only moves if the keyboard would cover it (the browser then lifts it just above).
  useEffect(() => {
    const typing = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA'); };
    const root = document.documentElement;
    // first value always (the box may already be focused when Home opens), then only while not typing
    const set = () => { if (!typing() || !root.style.getPropertyValue('--hh')) root.style.setProperty('--hh', `${window.innerHeight}px`); };
    set();
    window.addEventListener('resize', set);
    window.addEventListener('orientationchange', set);
    return () => { window.removeEventListener('resize', set); window.removeEventListener('orientationchange', set); };
  }, []);

  if (sp.get('landing') === '1') return <Landing />;
  if (!wantsAsk) {
    if (!config || !me) return <main className="screen home" aria-busy="true" />;
    // "Try it free" on the landing page lets anyone use the search bar; sign-in comes with the first question.
    const localIn = typeof window !== 'undefined' && localStorage.getItem('chalk_local_in') === '1';
    if (!me.signedIn && !me.guest && !localIn) return <Landing />;
  }

  const has = !!q.trim();
  const fpd = config?.signupFree ?? 2;
  const perDayText = `${fpd} free lesson${fpd === 1 ? '' : 's'}`;
  const left = me?.unlimited ? Infinity : me?.freeLessons ?? 0, credits = me?.credits ?? 0;
  const local = config?.mode !== 'full';
  const canStart = local || !!me?.unlimited || !!me?.pass || left > 0 || credits > 0;
  const note = me?.unlimited ? 'Unlimited on your account.' : me?.pass ? '' : left > 0 ? `Uses 1 of today's ${left} free lesson${left > 1 ? 's' : ''}.` : credits > 0 ? `Uses 1 of your ${credits} lessons.` : `You've used today's free lessons. They refill ${refillIn()}.`;
  return (
    <main className="screen home">
      <Menu />
      {!sheet && !signIn && <PassLapseSheet />}
      {!sheet && !signIn && <RenameNotice />}
      {config?.mode === 'full' && me && !me.signedIn && (
        <button className="loginpill" onClick={() => google('')} disabled={gBusy}>{gBusy && !signIn ? 'One moment…' : 'Log in'}</button>
      )}
      <div className="center">
        <Brand logo={false} />
        <form className={'ask' + (listening || pvMic ? ' mic' : '')} onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          {listening || pvMic ? (
            <MicBar level={() => (pvMic ? Math.abs(Math.sin(Date.now() / 260)) * (0.3 + Math.random() * 0.6) : lis.current?.level() ?? 0)} onStop={pvMic ? () => setPvMic(false) : mic} onCancel={() => { if (pvMic) { setPvMic(false); return; } lis.current?.cancel(); lis.current = null; setListening(false); setQ(''); }} />
          ) : (
            <>
              <textarea
                id="q" ref={ta} rows={1} value={q} placeholder="Ask anything" aria-label="Your question"
                onChange={(e) => { setQ(e.target.value); grow(); }}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q); } }}
              />
              <input ref={shoot} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; setSource(false); snapPhoto(f); }} />
              <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; setSource(false); snapPhoto(f); }} />
              <button type="button" className="round cam" aria-label="Snap a question" onClick={() => setSource(true)} disabled={busy || snapState === 'reading'}>
                <Icon name="camera" />
              </button>
              <button type="button" className="round silver" aria-label={has ? 'Ask' : 'Speak your question'} onClick={mic} disabled={busy}>
                <Icon name={has ? 'send' : 'mic'} />
              </button>
            </>
          )}
        </form>
        <button className={'libhit' + (hit ? ' on' : '')} onClick={() => hit && router.push(`/l/${hit.id}`)} tabIndex={hit ? 0 : -1}>
          {hit?.same ? 'Already in the library. Watch it now' : 'A related lesson is in the library. Watch it'}
        </button>
      </div>

      {source && !snapState && (
        <>
          <div className="scrim" onClick={() => setSource(false)} />
          <div className="sheet" role="dialog" aria-label="Snap a question">
            <div className="grab" />
            <h3 className="hand">Snap a question</h3>
            <p className="muted">Take a photo of the question, or pick one you already have.</p>
            <div className="row">
              <button className="chip" onClick={() => shoot.current?.click()}>Take a photo</button>
              <button className="chip ghost" onClick={() => pick.current?.click()}>Choose from gallery</button>
            </div>
          </div>
        </>
      )}
      {snapState && (
        <>
          <div className="scrim" onClick={() => snapState !== 'reading' && setSnapState(null)} />
          <div className="sheet" role="dialog" aria-label="Snapped questions">
            <div className="grab" />
            {snapState === 'reading' && (
              <>
                <h3 className="hand">Reading your photo</h3>
                <p className="muted">Finding the questions <span className="dots"><i /><i /><i /></span></p>
              </>
            )}
            {(snapState === 'none' || snapState === 'error') && (
              <>
                <h3 className="hand">{snapState === 'none' ? 'No question found' : 'Couldn\u2019t read that'}</h3>
                <p className="muted">{snapState === 'none' ? 'That photo doesn\u2019t show a question I can work on. Try one with the question in clear view, in good light.' : snapMsg}</p>
                <div className="row">
                  <button className="chip ghost" onClick={() => setSnapState(null)}>Close</button>
                  <button className="chip" onClick={() => { setSnapState(null); setSource(true); }}>Try another photo</button>
                </div>
              </>
            )}
            {snapState === 'list' && snap && (
              <>
                <h3 className="hand">Found {snap.questions.length} question{snap.questions.length === 1 ? '' : 's'}</h3>
                <p className="muted">Pick one. Each opens as its own lesson, worked out step by step and checked.{snap.done.length ? ` ${snap.done.length} done.` : ''}</p>
                <div className="snaplist">
                  {snap.questions.map((q, i) => (
                    <button key={i} className="snaprow" disabled={busy} onClick={() => openSnap(i)}>
                      <span className="snapn">{q.n}</span>
                      <span className="snapt">{q.preview || q.text.slice(0, 60)}</span>
                      <span className="snapst">{snap.done.includes(i) ? 'Done' : snap.lessons[i] ? 'Ready' : ''}</span>
                    </button>
                  ))}
                </div>
                {snap.note && <p className="muted">{snap.note}</p>}
                <div className="row">
                  <button className="chip ghost" onClick={() => { setSnapState(null); setSource(true); }}>Another photo</button>
                  {(me?.pass || me?.unlimited) && snap.all !== 'finished' && (snap.all === 'running'
                    ? <button className="chip ghost" onClick={() => { stopSolveAll(); }}>Stop writing the rest</button>
                    : <button className="chip" onClick={() => { solveAll(); }}>Solve all</button>)}
                </div>
                {(me?.pass || me?.unlimited) && snap.all === 'running' && <p className="muted">Writing the rest in the background. Each one still opens when you pick it.</p>}
              </>
            )}
          </div>
        </>
      )}

      {checkFailed != null && (
        <>
          <div className="scrim" onClick={() => !gBusy && setCheckFailed(null)} />
          <div className="sheet" role="dialog" aria-label="Open in another browser">
            <div className="grab" />
            <h3 className="hand">This browser can&rsquo;t start a free try</h3>
            <p className="muted">&ldquo;{checkFailed}&rdquo;</p>
            <p className="muted">
              Creide couldn&rsquo;t confirm this is a normal browser. It usually works in {isIOS() ? 'Safari' : 'Chrome'}, especially if you opened Creide from inside another app. Your question comes with you.
            </p>
            <div className="row" style={{ marginTop: 12 }}>
              {(isIOS() || isAndroid()) && <button className="btn pri" onClick={() => openElsewhere(checkFailed)}>{isIOS() ? 'Open in Safari' : 'Open in Chrome'}</button>}
              <button className="btn" onClick={async () => { const ok = await copyLink(checkFailed); setCopied(ok ? 'Copied' : 'Long-press the address bar'); setTimeout(() => setCopied(null), 2000); }}>{copied ?? 'Copy link'}</button>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button className="btn" disabled={busy} onClick={() => { const t = checkFailed; setCheckFailed(null); setSheet({ text: t, guest: true }); }}>Try again</button>
              <button className="btn gbtn" disabled={gBusy} onClick={() => google(checkFailed)}>{gBusy ? 'One moment…' : <><GoogleG />Continue with Google</>}</button>
            </div>
          </div>
        </>
      )}

      {signIn && (
        <>
          <div className="scrim" onClick={() => !gBusy && setSignIn(null)} />
          <div className="sheet" role="dialog" aria-label="Sign in">
            <div className="grab" />
            <h3 className="hand">{me?.guest || (config?.guest && me?.guestLeft === 0) ? 'Sign in to keep going' : 'Sign in to start this lesson'}</h3>
            <p className="muted">&ldquo;{signIn}&rdquo;</p>
            {signWhy && <p className="muted" role="status">{signWhy} Sign in with Google to start straight away.</p>}
            <p className="muted">{me?.guest ? `Sign in to keep your lesson and get ${perDayText} every day.` : `It\u2019s free with your Google account, and you get ${perDayText} every day.`}</p>
            <button className="btn pri gbtn" style={{ width: '100%', height: 52, marginTop: 14 }} onClick={() => google(signIn)} disabled={gBusy}>{gBusy ? 'One moment…' : <><GoogleG />Continue with Google</>}</button>
            <AgreeLine />
          </div>
        </>
      )}

      {sheet && (
        <>
          <div className="scrim" onClick={() => setSheet(null)} />
          <div className="sheet" role="dialog" aria-label="New lesson">
            <div className="grab" />
            {sheet.clarify ? (
              <>
                <h3>{sheet.clarify.question}</h3>
                <div className="chips">
                  {sheet.clarify.options.map((o) => (
                    <button key={o.label} className="chip" disabled={busy || !canStart} onClick={() => start(o.query)}>{o.label}</button>
                  ))}
                  <button className="chip ghost" onClick={() => { setSheet(null); setQ(sheet.text); setTimeout(() => ta.current?.focus(), 50); }}>Something else</button>
                </div>
                {config?.mode === 'full' && note && <p className="muted">{note}</p>}
                {!canStart && <div className="row"><button className="btn pri" onClick={() => router.push('/credits?wall=1')}>Top up</button></div>}
              </>
            ) : (
              <>
                <h3>&ldquo;{sheet.text}&rdquo;</h3>
                <p className="muted">{sheet.guest ? (hit?.same ? 'This one is already in the library, free to watch. Or try a new lesson of your own, no sign-in needed.' : 'Your free try. No sign-in needed.') : note}</p>
                <div className="row">
                  {sheet.guest && hit?.same ? <button className="btn" onClick={() => router.push(`/l/${hit.id}`)}>Watch it free</button> : <button className="btn" onClick={() => setSheet(null)}>Cancel</button>}
                  {canStart || sheet.guest ? (
                    <button className="btn pri" disabled={busy} onClick={() => start(sheet.text)}>{busy ? 'Starting…' : 'Start lesson'}</button>
                  ) : (
                    <button className="btn pri" onClick={() => router.push('/credits?wall=1')}>Top up</button>
                  )}
                </div>
                {sheet.guest && <AgreeLine style={{ marginTop: 12 }} />}
              </>
            )}
          </div>
        </>
      )}
    </main>
  );
}

const CHECK_FAILED = '__check_failed__';
const isIOS = () => typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
const isAndroid = () => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
const lessonLink = (q: string) => `${location.origin}/?q=${encodeURIComponent(q)}`;
/** Hand the page to the phone's real browser, with the question in the address. */
function openElsewhere(q: string) {
  const u = new URL(lessonLink(q));
  if (isAndroid()) location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
  else if (isIOS()) location.href = `x-safari-https://${u.host}${u.pathname}${u.search}`;
}
// "Same lesson" only when the words of the question and the lesson really overlap; a looser match is just "related".
const STOP = new Set(['a','an','the','of','to','in','on','for','and','or','is','are','how','what','why','does','do','me','my','about','explain','teach','show','with','can','you','i']);
const words = (t: string) => new Set(t.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)));
function overlap(a: Set<string>, b: Set<string>) { if (!a.size || !b.size) return 0; let n = 0; a.forEach((w) => { if (b.has(w)) n++; }); return n / Math.max(a.size, b.size); }
function sameLesson(q: string, h: { title: string; query?: string; score?: number }) {
  if ((h.score ?? 0) >= 2) return true;
  const a = words(q);
  return Math.max(overlap(a, words(h.title)), overlap(a, words(h.query || ''))) >= 0.6;
}

async function copyLink(q: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(lessonLink(q)); return true; } catch { return false; }
}

export default function Page() {
  return <Suspense><Home /></Suspense>;
}
