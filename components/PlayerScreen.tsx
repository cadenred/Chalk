'use client';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { startListening, type Listening } from '@/lib/client/mic';
import { BoardEngine } from '@/lib/board/engine';
import { Player, type PlayerView } from '@/lib/player/player';
import { DemoSource, NetSource } from '@/lib/player/sources';
import { unlockAudio } from '@/lib/player/voice';
import { DEMO_ID } from '@/lib/demo';
import type { LessonMeta } from '@/lib/types';
import { Icon } from './Icon';
import { OutlineSheet } from './OutlineSheet';

const sub = (s: string) => s.split(/_(\w+)/).map((p, i) => (i % 2 ? <sub key={i}>{p}</sub> : p));

export function PlayerScreen({ id, live, startAt }: { id: string; live: boolean; startAt: number }) {
  const { config, me, toast, saveResume } = useApp();
  const router = useRouter();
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
    const source = meta.demo || id === DEMO_ID ? new DemoSource() : new NetSource(meta.id, isLive, meta.outline);
    const p = new Player({
      lessonId: meta.id,
      title: meta.title,
      board: engine,
      source,
      startAt: Math.min(startAt, Math.max(0, (meta.stepCount || 1) - 1)),
      onProgressSave: (step) => saveResume(step == null ? null : { id: meta.slug || meta.id, title: meta.title, step }, meta.slug || meta.id),
      onExit: () => { router.push('/'); toast('Saved. Resume from here whenever you like.'); },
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
    if (config && !config.ai) { toast('Questions need the AI key.'); return; }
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
    const known = (r: string) => !!p.labelFor(r);
    let ref: string | null;
    if (g.lasso) {
      ref = eng.lassoRef(g.pts, known);
      const l = g.lasso;
      setTimeout(() => { l.style.transition = 'opacity .4s'; l.style.opacity = '0'; setTimeout(() => l.remove(), 400); }, 600);
      if (!ref) { toast('Circle something that was drawn'); return; }
    } else ref = eng.hitRef(e.clientX, e.clientY, known);
    if (ref) p.explain(ref);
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
        <div className="bar" style={{ paddingLeft: 0 }}><button className="round" aria-label="Back" onClick={() => router.push('/')}><Icon name="back" /></button><b>Lesson</b></div>
        <p className="empty">{loadErr}</p>
      </main>
    );
  }

  const v = view;
  const card = v?.card;
  return (
    <section className="player" aria-label="Lesson">
      <div className="phead">
        <button className="round" aria-label="Back" onClick={() => router.push('/')}><Icon name="back" /></button>
        <div className="tt">
          <b>{v?.title || meta?.title || ' '}</b>
        </div>
        <button className="round" aria-label="Share lesson" onClick={share}><Icon name="share" /></button>
        <button className="round" aria-label={muted ? 'Sound off' : 'Sound on'} onClick={toggleMute}><Icon name={muted ? 'mute' : 'sound'} /></button>
      </div>
      {/* Steps still being written show as chalk dashes; the one being written now draws itself in. */}
      <div className="prog">{(v?.progress || []).map((f, i) => {
        const unwritten = v?.rows[i]?.state === 'prep';
        const writing = unwritten && v?.rows.findIndex((r) => r.state === 'prep') === i;
        return <i key={i} className={writing ? 'wr' : unwritten ? 'un' : ''}><b style={{ width: `${Math.round(f * 100)}%` }} /></i>;
      })}</div>
      <div className="boardwrap">
        <svg ref={svgRef} className="board" aria-label="Lesson board" preserveAspectRatio="xMidYMid meet" onPointerDown={onBoardDown} onPointerMove={onBoardMove} onPointerUp={onBoardUp} onPointerCancel={() => (gest.current = null)} />
        {listen && (
          <div className="listen">
            <div className="lh">{!listen.typed && <div className="bars"><i /><i /><i /><i /></div>}<span>{listen.label}</span></div>
            {listen.typed ? (
              <form onSubmit={(e) => { e.preventDefault(); const t = listen.text.trim(); setListen(null); if (t) P()?.ask(t); else P()?.releaseHold(true); }}>
                <input autoFocus value={listen.text} onChange={(e) => setListen({ ...listen, text: e.target.value })} placeholder="Ask about this step" aria-label="Your question" />
                <button className="round silver" aria-label="Ask"><Icon name="send" /></button>
              </form>
            ) : <div className="q">{listen.text}</div>}
          </div>
        )}
        {(card || needStart || !meta) && (
          <div className="ov">
            <div className="card">
              {!meta && <><h3>One moment</h3><p>Opening the lesson <span className="dots"><i /><i /><i /></span></p></>}
              {meta && needStart && (
                <>
                  <h3>{meta.title}</h3>
                  <div className="row"><button className="btn pri" onClick={() => { unlockAudio(); setNeedStart(false); P()?.start(); }}>Play</button></div>
                </>
              )}
              {!needStart && card?.kind === 'wait' && <><h3>One moment</h3><p>Step {card.step + 1} is still being written. It&rsquo;ll start on its own <span className="dots"><i /><i /><i /></span></p></>}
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
                  {card.live && <p>It&rsquo;s saved to the library, so the next person who asks gets it instantly.</p>}
                  <div className="row">
                    <button className="btn" onClick={share}>Share</button>
                    <button className="btn" onClick={() => P()?.jump(0)}>Watch again</button>
                    <button className="btn pri" onClick={() => router.push('/?new=1')}>Ask a follow-up</button>
                  </div>
                </>
              )}
              {!needStart && card?.kind === 'error' && (
                <>
                  <h3>That didn&rsquo;t work</h3>
                  <p>{card.message}</p>
                  <div className="row">
                    <button className="btn" onClick={() => router.push('/')}>Home</button>
                    {v && v.step >= 0 ? <button className="btn pri" onClick={() => P()?.replayStep()}>Try again</button> : <button className="btn pri" onClick={() => location.reload()}>Try again</button>}
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {v?.asideLabel && (
        <div className="asidebar"><span>{v.asideLabel}</span><button onClick={() => P()?.skipAside()}>Back to lesson</button></div>
      )}
      <div className={'cap' + (v?.captionAside ? ' aside' : '')} aria-live="polite">{v?.caption}</div>
      <div className="status">
        <span>{v?.statusLeft}</span>
        <span className="stream">
          {v?.statusRight === 'last' && 'Last step'}
        </span>
      </div>
      <div className="ctrl">
        <button className="round" aria-label={v?.paused ? 'Play' : 'Pause'} onClick={() => P()?.togglePlay()}><Icon name={v?.paused ? 'play' : 'pause'} /></button>
        <button className="tb" onClick={() => P()?.simpler()} disabled={!v || v.step < 0}>Simpler</button>
        <button
          className={'round silver ptt' + (listen && !listen.typed ? ' live' : '')} aria-label="Hold to ask a question"
          onPointerDown={pttDown} onPointerUp={pttUp} onPointerCancel={pttUp} onPointerLeave={pttUp} onContextMenu={(e) => e.preventDefault()}
        ><Icon name="mic" /></button>
        <button className="tb" onClick={() => setOutlineOpen(true)}>Outline</button>
        <button className="round" aria-label="Replay this step" onClick={() => P()?.replayStep()} disabled={!v || v.step < 0}><Icon name="replay" /></button>
      </div>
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
