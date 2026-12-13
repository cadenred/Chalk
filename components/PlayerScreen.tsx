'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { startListening, type Listening } from '@/lib/client/mic';
import { BoardEngine } from '@/lib/board/engine';
import { Player, type PlayerView } from '@/lib/player/player';
import { DemoSource, NetSource } from '@/lib/player/sources';
import { unlockAudio } from '@/lib/player/voice';
import { staticLesson } from '@/lib/demo';
import type { ImageSource, LessonMeta } from '@/lib/types';
import { imageSource } from '@/lib/credit';
import { HelpButton } from './Help';
import { Icon } from './Icon';
import { OutlineSheet } from './OutlineSheet';
import { useBack } from '@/lib/client/back';
import { googleSignIn } from '@/lib/client/signin';
import { GoogleG } from './GoogleG';
import { AgreeLine } from './LegalPage';

const sub = (s: string) => s.split(/_(\w+)/).map((p, i) => (i % 2 ? <sub key={i}>{p}</sub> : p));

/** The waiting bubble: three breathing dots and one line saying what's being written. */
function Thinking({ t }: { t: PlayerView['thinking'] | undefined }) {
  const [shown, setShown] = useState(t ?? null);
  const [out, setOut] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (t) {
      setShown(t); setOut(false); setSlow(false);
      if (t.slow === '') return;
      const h = setTimeout(() => setSlow(true), t.low ? 10000 : 12000);
      return () => clearTimeout(h);
    }
    setOut(true);
    const h = setTimeout(() => { setShown(null); setOut(false); }, 450);
    return () => clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.key]);
  if (!shown) return null;
  const text = slow ? (shown.slow || 'Taking longer than usual') : shown.text;
  return (
    <div className={'think' + (shown.low ? ' low' : '') + (out ? ' out' : '')} role="status" aria-live="polite">
      <div className="bub"><i /><i /><i /></div>
      <div className="ln" key={text}>{text}</div>
    </div>
  );
}

export function PlayerScreen({ id, live, startAt }: { id: string; live: boolean; startAt: number }) {
  const { config, me, toast, saveResume, supabase } = useApp();
  // Guests: sign in with Google, keeping this lesson (their guest login is linked to the Google account).
  const [gBusy, setGBusy] = useState(false);
  const fpd = config?.signupFree ?? 2;
  const perDayText = `${fpd} free lesson${fpd === 1 ? '' : 's'}`;
  const signIn = async () => {
    const sb = supabase();
    if (!sb) { router.push('/login?next=' + encodeURIComponent(location.pathname)); return; }
    setGBusy(true);
    const err = await googleSignIn(sb, location.pathname, !!me?.guest);
    if (err) { setGBusy(false); toast(err); }
  };
  const router = useRouter();
  const back = useBack(); // to wherever they opened the lesson from (Admin, Library, Home…)
  const svgRef = useRef<SVGSVGElement>(null);
  const playerRef = useRef<Player | null>(null);
  const engineRef = useRef<BoardEngine | null>(null);
  const [meta, setMeta] = useState<LessonMeta | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [view, setView] = useState<PlayerView | null>(null);
  const [needStart, setNeedStart] = useState(false);
  const [muted, setMuted] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [listen, setListen] = useState<{ text: string; label: string; typed: boolean } | null>(null);
  const lis = useRef<Listening | null>(null);
  const progRef = useRef<HTMLDivElement>(null);
  const scrub = useRef<{ x0: number; moved: boolean } | null>(null);
  const [scrubAt, setScrubAt] = useState<{ i: number; f: number } | null>(null);
  const lastTap = useRef<{ t: number; side: number } | null>(null);
  const [skipFx, setSkipFx] = useState<{ side: number; key: number } | null>(null);
  const [srcSheet, setSrcSheet] = useState<ImageSource | null>(null);
  const holding = useRef(false);

  /* load lesson metadata */
  useEffect(() => {
    let off = false;
    fetch(`/api/lessons/${encodeURIComponent(id)}`).then(async (r) => {
      const text = await r.text();
      if (off) return;
      let j: { error?: string } & Record<string, unknown> = {};
      try { j = JSON.parse(text); } catch { /* not JSON: a crash or a hosting error page */ }
      if (!r.ok) setLoadErr(j.error || (r.status === 404 ? 'Lesson not found.' : `The server had a problem (error ${r.status}).`));
      else if (!j.id) setLoadErr(`The server sent something unexpected (error ${r.status}).`);
      else setMeta(j as unknown as LessonMeta);
    }).catch(() => !off && setLoadErr("Can't reach the server. Check your connection and try again."));
    return () => { off = true; };
  }, [id]);

  /* build the player once we know what we're playing */
  useEffect(() => {
    if (!meta || !svgRef.current) return;
    const engine = new BoardEngine(svgRef.current);
    engineRef.current = engine;
    const isLive = live && meta.status === 'generating';
    const source = meta.demo || staticLesson(id) ? new DemoSource(staticLesson(id) ? id : 'demo') : new NetSource(meta.id, isLive, meta.outline);
    const p = new Player({
      lessonId: meta.id,
      title: meta.title,
      board: engine,
      source,
      startAt: Math.min(startAt, Math.max(0, (meta.stepCount || 1) - 1)),
      onProgressSave: (step) => saveResume(step == null ? null : { id: meta.slug || meta.id, title: meta.title, step }, meta.slug || meta.id),
      onExit: () => { back(); toast('Saved. Resume from here whenever you like.'); },
      onNeed: (what, msg) => {
        toast(msg);
        if (what === 'auth') router.push('/login?next=' + encodeURIComponent(location.pathname));
        if (what === 'credits') router.push('/credits?wall=1');
      },
    });
    playerRef.current = p;
    const unsub = p.subscribe(setView);
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive;
    if (active === false) setNeedStart(true);
    else p.start();
    const vis = () => { if (document.hidden) p.pause(); };
    document.addEventListener('visibilitychange', vis);
    return () => { unsub(); p.destroy(); document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const P = () => playerRef.current;

  /* ---------- push to talk ---------- */
  const pttDown = useCallback((e?: React.PointerEvent | KeyboardEvent) => {
    e?.preventDefault();
    const p = P();
    if (!p || holding.current) return;
    if (config?.mode === 'full' && !me?.signedIn) { toast('Sign in to ask questions.'); return; }
    if (config && !config.ai) { toast('Questions aren’t available right now.'); return; }
    if (!p.holdForQuestion()) { toast('You can ask once the first step starts'); return; }
    holding.current = true;
    const l = startListening(!!config?.stt, (t) => setListen((s) => (s ? { ...s, text: t } : s)));
    if (!l) {
      holding.current = false;
      setListen({ text: '', label: 'Type your question', typed: true });
      return;
    }
    lis.current = l;
    setListen({ text: '', label: "Listening. Release when you're done.", typed: false });
  }, [config, me, toast]);

  const pttUp = useCallback(async () => {
    if (!holding.current) return;
    holding.current = false;
    const l = lis.current;
    lis.current = null;
    setListen((s) => (s ? { ...s, label: 'Got it' } : s));
    try {
      const text = ((await l?.stop()) || '').trim();
      if (!text) { setListen(null); toast("Didn't catch that. Hold the mic while you speak."); P()?.releaseHold(true); return; }
      setListen({ text, label: 'Got it', typed: false });
      setTimeout(() => { setListen(null); P()?.ask(text); }, 500);
    } catch (err) {
      setListen(null);
      toast(err instanceof Error ? err.message : "Couldn't hear that.");
      P()?.releaseHold(true);
    }
  }, [toast]);

  /** Keyboard button: pause and type a question instead of speaking it. */
  const typeQ = useCallback(() => {
    const p = P();
    if (!p || holding.current) return;
    if (config?.mode === 'full' && !me?.signedIn) { toast('Sign in to ask questions.'); return; }
    if (config && !config.ai) { toast('Questions aren’t available right now.'); return; }
    if (!p.holdForQuestion()) { toast('You can ask once the first step starts'); return; }
    setListen({ text: '', label: 'Type your question', typed: true });
  }, [config, me, toast]);
  const cancelTyped = () => { setListen(null); P()?.releaseHold(true); };

  /* ---------- progress bar: tap a step to jump, press and drag to scrub ---------- */
  const posAt = (clientX: number) => {
    const kids = [...(progRef.current?.children || [])] as HTMLElement[];
    for (let k = 0; k < kids.length; k++) {
      const r = kids[k].getBoundingClientRect();
      if (clientX <= r.right + 2 || k === kids.length - 1) return { i: k, f: Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width))) };
    }
    return null;
  };
  const onProgDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!view || view.step < 0) return;
    scrub.current = { x0: e.clientX, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onProgMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = scrub.current;
    if (!s) return;
    if (!s.moved && Math.abs(e.clientX - s.x0) > 6) s.moved = true;
    if (s.moved) { const p = posAt(e.clientX); if (p && P()?.isWritten(p.i)) setScrubAt(p); }
  };
  const onProgUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = scrub.current, p = P();
    scrub.current = null;
    const at = scrubAt ?? posAt(e.clientX);
    setScrubAt(null);
    if (!s || !at || !p || !view) return;
    if (!p.isWritten(at.i)) { toast('Not ready yet'); return; }
    p.seek(at.i, s.moved || at.i === view.step ? at.f : 0);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code === 'Space' && !e.repeat && t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA') pttDown(e);
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') pttUp(); };
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    return () => { document.removeEventListener('keydown', down); document.removeEventListener('keyup', up); };
  }, [pttDown, pttUp]);

  /* ---------- tap or circle anything on the board ---------- */
  const gest = useRef<{ pts: { x: number; y: number }[]; x: number; y: number; lasso: SVGPathElement | null } | null>(null);
  const onBoardDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const eng = engineRef.current, p = P();
    if (!eng || !p || (view?.step ?? -1) < 0) return;
    const pt = eng.toBoard(e.clientX, e.clientY);
    gest.current = { pts: [{ x: pt.x, y: pt.y }], x: e.clientX, y: e.clientY, lasso: null };
    svgRef.current?.setPointerCapture(e.pointerId);
  };
  const onBoardMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gest.current, eng = engineRef.current;
    if (!g || !eng) return;
    const pt = eng.toBoard(e.clientX, e.clientY);
    g.pts.push({ x: pt.x, y: pt.y });
    if (!g.lasso && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 14) {
      g.lasso = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      g.lasso.setAttribute('class', 'ch y');
      g.lasso.setAttribute('style', 'stroke-width:2;opacity:.85');
      eng.gest.appendChild(g.lasso);
    }
    g.lasso?.setAttribute('d', 'M' + g.pts.map((q) => q.x.toFixed(1) + ' ' + q.y.toFixed(1)).join(' L'));
  };
  const onBoardUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const g = gest.current, eng = engineRef.current, p = P();
    gest.current = null;
    if (!g || !eng || !p) return;
    if (!g.lasso) {
      const img = eng.sourceAt(e.clientX, e.clientY);
      if (img) { lastTap.current = null; setSrcSheet(imageSource(img)); return; }
    }
    const known = (r: string) => !!p.labelFor(r);
    let ref: string | null;
    if (g.lasso) {
      ref = eng.lassoRef(g.pts, known);
      const l = g.lasso;
      setTimeout(() => { l.style.transition = 'opacity .4s'; l.style.opacity = '0'; setTimeout(() => l.remove(), 400); }, 600);
      if (!ref) { toast('Circle something that was drawn'); return; }
    } else ref = eng.hitRef(e.clientX, e.clientY, known);
    if (ref) { lastTap.current = null; p.explain(ref); return; }
    if (g.lasso) return;
    // double-tap the left or right of the board: skip back or forward 10 seconds
    const r = svgRef.current!.getBoundingClientRect();
    const rel = (e.clientX - r.left) / r.width;
    const side = rel < 0.38 ? -1 : rel > 0.62 ? 1 : 0;
    const now = performance.now();
    const last = lastTap.current;
    if (side && last && last.side === side && now - last.t < 340) {
      lastTap.current = null;
      p.seekBy(side * 10);
      setSkipFx({ side, key: now });
      setTimeout(() => setSkipFx((s) => (s && s.key === now ? null : s)), 650);
    } else lastTap.current = side ? { t: now, side } : null;
  };

  /* ---------- misc ---------- */
  const share = async () => {
    const url = `${location.origin}/l/${meta?.slug || meta?.id || id}`;
    const title = view?.title || meta?.title || 'Chalk';
    if (navigator.share) { navigator.share({ title, url }).catch(() => {}); return; }
    try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { toast(url); }
  };
  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    P()?.setMuted(m);
    toast(m ? 'Sound off. Captions keep going.' : 'Sound on');
  };

  if (loadErr) {
    return (
      <main className="screen page">
        <div className="bar" style={{ paddingLeft: 0 }}><button className="round" aria-label="Back" onClick={back}><Icon name="back" /></button><b>Lesson</b></div>
        <p className="empty">{loadErr}</p>
      </main>
    );
  }

  const v = view;
  const card = v?.card;
  return (
    <section className="player" aria-label="Lesson">
      <div className="phead">
        <button className="round" aria-label="Back" onClick={back}><Icon name="back" /></button>
        <div className="tt">
          <b>{v?.title || meta?.title || ' '}</b>
        </div>
        <HelpButton />
        <button className="round" aria-label="Share lesson" onClick={share}><Icon name="share" /></button>
        <button className="round" aria-label={muted ? 'Sound off' : 'Sound on'} onClick={toggleMute}><Icon name={muted ? 'mute' : 'sound'} /></button>
      </div>
      {/* Steps still being written show as chalk dashes; the one being written now draws itself in. */}
      <div className="prog" ref={progRef} onPointerDown={onProgDown} onPointerMove={onProgMove} onPointerUp={onProgUp} onPointerCancel={() => { scrub.current = null; setScrubAt(null); }}>{(v?.progress || []).map((f, i) => {
        const unwritten = v?.rows[i]?.state === 'prep';
        const writing = unwritten && v?.rows.findIndex((r) => r.state === 'prep') === i;
        const shown = scrubAt ? (i < scrubAt.i ? 1 : i === scrubAt.i ? scrubAt.f : 0) : f;
        return <i key={i} className={(writing ? 'wr' : unwritten ? 'un' : '') + (scrubAt ? ' scrub' : '')}><b style={{ width: `${Math.round(shown * 100)}%` }} /></i>;
      })}</div>
      <div className="boardwrap">
        <svg ref={svgRef} className="board" aria-label="Lesson board" preserveAspectRatio="xMidYMid meet" onPointerDown={onBoardDown} onPointerMove={onBoardMove} onPointerUp={onBoardUp} onPointerCancel={() => (gest.current = null)} />
        <Thinking t={needStart ? null : v?.thinking} />
        {skipFx && <div key={skipFx.key} className={'skipfx ' + (skipFx.side < 0 ? 'l' : 'r')}>{skipFx.side < 0 ? '−10s' : '+10s'}</div>}
        {listen && (
          <div className={'listen' + (listen.typed ? ' typed' : '')}>
            {!listen.typed && <div className="lh">{!listen.typed && <div className="bars"><i /><i /><i /><i /></div>}<span>{listen.label}</span></div>}
            {listen.typed ? (
              <form onSubmit={(e) => { e.preventDefault(); const t = listen.text.trim(); setListen(null); if (t) P()?.ask(t); else P()?.releaseHold(true); }}>
                <input autoFocus value={listen.text} onChange={(e) => setListen({ ...listen, text: e.target.value })} onKeyDown={(e) => e.key === 'Escape' && cancelTyped()} placeholder="Ask about this step" aria-label="Your question" enterKeyHint="send" />
                <button type="button" className="round" aria-label="Cancel" onClick={cancelTyped}><Icon name="close" /></button>
                <button className="round silver" aria-label="Ask"><Icon name="send" /></button>
              </form>
            ) : <div className="q">{listen.text}</div>}
          </div>
        )}
        {((card && card.kind !== 'wait') || needStart || !meta) && (
          <div className="ov">
            <div className="card">
              {!meta && <><h3>One moment</h3><p>Opening the lesson <span className="dots"><i /><i /><i /></span></p></>}
              {meta && needStart && (
                <>
                  <h3>{meta.title}</h3>
                  <div className="row"><button className="btn pri" onClick={() => { unlockAudio(); setNeedStart(false); P()?.start(); }}>Play</button></div>
                </>
              )}
              {!needStart && card?.kind === 'recap' && (
                <>
                  <h3>Recap</h3>
                  <p className="small">Chapter {card.chapter + 1}{card.title ? ` · ${card.title}` : ''}</p>
                  <ol>{card.items.map((t, i) => <li key={i} className={i === card.cur ? 'cur' : ''}>{sub(t)}</li>)}</ol>
                  <div className="row">
                    <button className="btn" onClick={() => P()?.recapReplay()}>Replay</button>
                    <button className="btn pri" onClick={() => P()?.recapContinue()}>{card.last ? 'Finish' : 'Continue'}</button>
                  </div>
                </>
              )}
              {!needStart && card?.kind === 'break' && (
                <>
                  <h3>Good place to pause</h3>
                  <p>{card.long ? "You've been at it a while. A proper break helps it stick." : 'A few minutes away helps it settle.'} Your place is saved.</p>
                  <div className="row">
                    <button className="btn" onClick={() => P()?.breakStop()}>Take a break</button>
                    <button className="btn pri" onClick={() => P()?.breakGo()}>Keep going</button>
                  </div>
                </>
              )}
              {!needStart && card?.kind === 'end' && (
                <>
                  <h3>That&rsquo;s the lesson</h3>
                  {card.live && <p>{meta?.hidden ? 'This topic stays private, so it isn\u2019t added to the public library.' : 'It\u2019s saved to the library, so anyone who asks the same thing can watch it free.'}</p>}
                  {me?.guest ? (
                    <>
                      <p>Sign in to keep this lesson and get {perDayText} every day.</p>
                      <button className="btn pri gbtn" style={{ width: '100%', height: 52, marginTop: 6 }} onClick={signIn} disabled={gBusy}>{gBusy ? 'One moment…' : <><GoogleG />Continue with Google</>}</button>
                      <AgreeLine style={{ marginTop: 6 }} />
                      <div className="row">
                        <button className="btn" onClick={() => P()?.jump(0)}>Watch again</button>
                        <button className="btn" onClick={() => router.push('/library')}>Library</button>
                      </div>
                    </>
                  ) : (
                  <div className="row">
                    <button className="btn" onClick={share}>Share</button>
                    <button className="btn" onClick={() => P()?.jump(0)}>Watch again</button>
                    <button className="btn pri" onClick={() => router.push('/?new=1')}>Ask a follow-up</button>
                  </div>
                  )}
                </>
              )}
              {!needStart && card?.kind === 'error' && (
                <>
                  <h3>{card.step != null ? 'Hit a snag' : 'That didn\u2019t work'}</h3>
                  <p>{card.message}</p>
                  {card.detail && <p className="small detail">{card.detail}</p>}
                  {card.step != null ? (
                    <div className="row">
                      {card.code === 'busy_upgrade' && <button className="btn pri" onClick={() => router.push('/credits')}>Upgrade</button>}
                      {(card.code === 'busy_guest' || card.code === 'guest_limit') && <button className="btn pri" onClick={signIn} disabled={gBusy}>{gBusy ? 'One moment…' : 'Sign in'}</button>}
                      {(card.code === 'busy_guest' || card.code === 'guest_limit') && <button className="btn" onClick={() => router.push('/library')}>Library</button>}
                      {card.code !== 'busy_guest' && card.code !== 'guest_limit' && <button className={card.code === 'busy_upgrade' ? 'btn' : 'btn pri'} onClick={() => P()?.retryStep(card.step!)}>Retry step {card.step + 1}</button>}
                      {card.step > 0 && !['busy_upgrade', 'busy_guest', 'guest_limit'].includes(card.code) && <button className="btn" onClick={() => P()?.seek(card.step! - 1, 0)}>Replay step {card.step}</button>}
                      <button className="btn" onClick={() => router.push('/')}>Home</button>
                    </div>
                  ) : (
                    <div className="row">
                      <button className="btn" onClick={() => router.push('/')}>Home</button>
                      <button className="btn pri" onClick={() => location.reload()}>Try again</button>
                    </div>
                  )}
                </>
              )}
              {!needStart && card?.kind === 'unfinished' && (
                <>
                  <h3>{card.message}</h3>
                  <p>This is everything written so far. It isn&rsquo;t in the library until it&rsquo;s finished.</p>
                  <div className="row">
                    {card.step > 0 && <button className="btn" onClick={() => P()?.jump(0)}>Watch again</button>}
                    <button className="btn" onClick={back}>Back</button>
                    <button className="btn pri" onClick={() => { location.href = `/l/${encodeURIComponent(meta?.id || id)}?finish=1&step=${card.step}`; }}>Finish this lesson</button>
                  </div>
                </>
              )}
              {!needStart && card?.kind === 'askfail' && (
                <>
                  <h3>Couldn&rsquo;t get an answer</h3>
                  <p className="askq">&ldquo;{card.question}&rdquo;</p>
                  <p className="small detail">{card.message}</p>
                  <div className="row">
                    <button className="btn" onClick={() => P()?.dismissAsk()}>Back to lesson</button>
                    {card.code === 'busy_upgrade' && <button className="btn pri" onClick={() => router.push('/credits')}>Upgrade</button>}
                    {(card.code === 'busy_guest' || card.code === 'guest_limit') && <button className="btn pri" onClick={signIn} disabled={gBusy}>{gBusy ? 'One moment…' : 'Sign in'}</button>}
                    {card.code !== 'guest_limit' && <button className={card.code === 'busy_upgrade' || card.code === 'busy_guest' ? 'btn' : 'btn pri'} onClick={() => P()?.retryAsk()}>Ask again</button>}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {v?.asideLabel && (
        <div className="asidebar"><span>{v.asideLabel}</span><button onClick={typeQ}>Ask</button><button onClick={() => P()?.skipAside()}>Back to lesson</button></div>
      )}
      <div className={'cap' + (v?.captionAside ? ' aside' : '')} aria-live="polite">{v?.caption}</div>
      <div className="status">
        <button className="sk" aria-label="Previous step" onClick={() => P()?.prevStep()} disabled={!v || v.step < 0}><Icon name="prev" /></button>
        <span className="sl">{v?.statusLeft}</span>
        <span className="stream">{v?.statusRight === 'last' && 'Last step'}</span>
        <button className="sk" aria-label="Next step" disabled={!v || v.step < 0 || v.step + 1 >= v.stepCount}
          onClick={() => { if (P()?.nextStep() === false) toast('Not ready yet'); }}><Icon name="next" /></button>
      </div>
      <div className="ctrl">
        <button className="round" aria-label={v?.paused ? 'Play' : 'Pause'} onClick={() => P()?.togglePlay()}><Icon name={v?.paused ? 'play' : 'pause'} /></button>
        <button className="tb" onClick={() => P()?.simpler()} disabled={!v || v.step < 0}>Simpler</button>
        <button
          className={'round silver ptt' + (listen && !listen.typed ? ' live' : '')} aria-label="Hold to ask a question"
          onPointerDown={pttDown} onPointerUp={pttUp} onPointerCancel={pttUp} onPointerLeave={pttUp} onContextMenu={(e) => e.preventDefault()}
        ><Icon name="mic" /></button>
        <button className="tb" onClick={() => setOutlineOpen(true)}>Outline</button>
        <button className="round" aria-label="Type a question" onClick={typeQ} disabled={!v || v.step < 0}><Icon name="keyboard" /></button>
      </div>
      {srcSheet && (
        <>
          <div className="scrim" onClick={() => setSrcSheet(null)} />
          <div className="sheet" role="dialog" aria-label="Image source">
            <div className="grab" />
            <h3>{srcSheet.title || 'Image'}</h3>
            <ul className="rules srcinfo">
              <li><span>Artist</span><span>{srcSheet.artist || 'Unknown'}</span></li>
              {srcSheet.license && <li><span>Licence</span><span>{srcSheet.license}</span></li>}
              <li><span>From</span><span>{srcSheet.site}</span></li>
            </ul>
            <div className="row">
              <button className="btn" onClick={() => setSrcSheet(null)}>Close</button>
              {srcSheet.url && <a className="btn pri" href={srcSheet.url} target="_blank" rel="noopener noreferrer">Open on {srcSheet.site === 'Openverse' ? 'Openverse' : 'Wikimedia'}</a>}
            </div>
          </div>
        </>
      )}
      <OutlineSheet open={outlineOpen} rows={v?.rows || []} onClose={() => setOutlineOpen(false)}
        onPick={(i) => {
          setOutlineOpen(false);
          const row = v?.rows[i];
          if (v && v.step < 0 && v.live) { toast('Step 1 starts in a moment'); return; }
          if (row && row.state === 'prep') toast(`Step ${i + 1} is still being written. It'll start when it's ready.`);
          P()?.jump(i);
        }}
      />
    </section>
  );
}
