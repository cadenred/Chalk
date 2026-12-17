'use client';
import { mark } from '@/lib/client/funnel';
import { fetchT } from '@/lib/client/net';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { startListening, type Listening } from '@/lib/client/mic';
import { BoardEngine } from '@/lib/board/engine';
import { Player, type Card, type PlayerView } from '@/lib/player/player';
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
import { RatePanel, ReportSheet } from './Feedback';
import { ChooseSheet, ConfirmCostSheet, ContinueSheet, DirectionCard, DirectionSheet, NewTopicSheet, TopicCard } from './Steer';
import { MicBar } from './MicBar';
import { Tracker, type TrackKind } from '@/lib/client/track';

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

/** The cards the owner can preview from Admin → Previews, shown over the demo lesson. */
function PREVIEW_CARDS(pv: string, free: number): Card | null {
  const last = pv === 'recap_last';
  switch (pv) {
    case 'busy': return { kind: 'error', step: 2, code: 'busy', message: 'Creide is very busy right now. Please try again in a little while.' };
    case 'busy_upgrade': return { kind: 'error', step: 2, code: 'busy_upgrade', message: 'Creide is busy right now. Pass holders get priority, so their lessons keep going.' };
    case 'busy_guest': return { kind: 'error', step: 2, code: 'busy_guest', message: 'Creide is very busy right now. Sign in to keep going, or watch a lesson from the library.' };
    case 'guest_limit': return { kind: 'error', step: 0, code: 'guest_limit', message: `Sign in to keep going. You get ${free} free lesson${free === 1 ? '' : 's'} every day.` };
    case 'error': return { kind: 'error', step: 2, code: '500', message: "Step 3 of 7 couldn't be written. Steps 1 to 2 are safe." };
    case 'start_error': return { kind: 'error', code: '500', message: 'Could not start that lesson.' };
    case 'askfail': return { kind: 'askfail', question: 'Why does the current stay the same?', message: 'Couldn\u2019t reach Creide. Check your connection and try again.', code: 'net' };
    case 'unfinished': return { kind: 'unfinished', message: 'Unfinished: 4 of 7 steps', step: 4 };
    case 'end': case 'end_guest': case 'end_copy': case 'rate': return { kind: 'end', live: true };
    case 'recap': case 'recap_last': return { kind: 'recap', chapter: 1, title: 'How voltage divides', items: ['Resistors in series share the voltage', 'The bigger resistor gets the bigger share', 'V = I \u00d7 R holds at every step'], cur: -1, last };
    case 'break': return { kind: 'break', long: false };
    default: return null;
  }
}

export function PlayerScreen({ id, live, startAt, startFrac = 0 }: { id: string; live: boolean; startAt: number; startFrac?: number }) {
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
  // Owner previews from Admin (?pv=busy, end_guest, rate…): show that card on top of this lesson.
  const [pv, setPv] = useState<string | null>(null);
  useEffect(() => { if (!meta?.solve) return; try { setQDone(JSON.parse(localStorage.getItem('chalk_qdone_' + meta.id) || '[]')); } catch { /* ignore */ } }, [meta?.id, meta?.solve]);
  useEffect(() => { if (me?.unlimited) setPv(new URLSearchParams(location.search).get('pv')); }, [me?.unlimited]);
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
  const autoStop = useRef<number | null>(null);
  const pttUpRef = useRef<(() => void) | null>(null);
  const trk = useRef<Tracker | null>(null);
  const stepRef = useRef(-1);
  const T = (k: TrackKind) => trk.current?.push(k, stepRef.current);
  const [rate, setRate] = useState(false);
  const [qDone, setQDone] = useState<number[]>([]); // snapped questions the student marked done
  const [report, setReport] = useState(false);
  const [steerUi, setSteerUi] = useState<null | 'direction' | 'continue' | { newTopic: string } | { choose: string } | { confirm: string; mode: 'auto' | 'redirect' | 'continue' } | { dir: { text: string; say: string; note: string } } | { topic: { say: string; topic: string } }>(null);
  const [steering, setSteering] = useState(false);

  /* load lesson metadata */
  useEffect(() => {
    let off = false;
    fetchT(`/api/lessons/${encodeURIComponent(id)}`, {}, 15000, true).then(async (r) => {
      const text = await r.text();
      if (off) return;
      let j: { error?: string } & Record<string, unknown> = {};
      try { j = JSON.parse(text); } catch { /* not JSON: a crash or a hosting error page */ }
      if (!r.ok) setLoadErr(j.error || (r.status === 404 ? 'Lesson not found.' : `The server had a problem (error ${r.status}).`));
      else if (!j.id) setLoadErr(`The server sent something unexpected (error ${r.status}).`);
      else setMeta(j as unknown as LessonMeta);
    }).catch(() => !off && setLoadErr(navigator.onLine ? "Can't reach the server. Check your connection and try again." : 'You\u2019re offline, and this lesson isn\u2019t saved on this phone yet. Lessons you\u2019ve watched play offline.'));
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
      solve: !!meta.solve,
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
    const tk = config?.mode === 'full' ? new Tracker(meta.id, new URLSearchParams(location.search).get('rate') === '1') : null;
    trk.current = tk;
    const unsub = p.subscribe(setView);
    const active = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive;
    if (active === false) setNeedStart(true);
    else p.start();
    const vis = () => { if (document.hidden) p.pause(); };
    document.addEventListener('visibilitychange', vis);
    return () => { unsub(); p.destroy(); tk?.destroy(); trk.current = null; document.removeEventListener('visibilitychange', vis); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const P = () => playerRef.current;

  // Owner previews of the steering sheets, the overlay, the toast and the mic bar (Admin → Previews). Nothing here changes anything.
  const [pvMic, setPvMic] = useState(false);
  useEffect(() => {
    if (!pv) return;
    const said = 'okay so I actually want to know how to make money';
    const sheets: Record<string, unknown> = {
      dir: { dir: { text: said, say: "Ah, you want to know how to actually make the money. This lesson doesn't go that way. Want to change direction?", note: '' } },
      dir_copy: { dir: { text: said, say: "Ah, you want to know how to actually make the money. This lesson doesn't go that way. Want to change direction?", note: 'This lesson is shared, so you\u2019d get your own copy. It uses one of today\u2019s lessons.' } },
      topic: { topic: { say: 'That sounds like a whole new lesson. Want to start a new lesson on bananas?', topic: 'bananas' } },
      choose: { choose: said },
      confirm: { confirm: said, mode: 'redirect' },
    };
    if (sheets[pv]) setSteerUi(sheets[pv] as never);
    if (pv === 'changing') setSteering(true);
    if (pv === 'mic') setPvMic(true);
    if (pv === 'toast') toast('Got it. Changing direction\u2026');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pv]);

  /** Keep going after the end, or teach the rest differently. "auto" first checks it isn't just a question. */
  const steer = async (text: string, mode: 'auto' | 'redirect' | 'continue', confirm = false) => {
    const p = P();
    if (pv) { toast('Preview only. Nothing changes.'); setSteerUi(null); setSteering(false); return; }
    if (!meta || !p) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) { toast('You\u2019re offline. Connect to change direction.'); if (mode === 'auto') p.ask(text); return; }
    setSteering(true);
    if (mode !== 'continue') { p.pause(); setSteerUi((u) => (u && typeof u === 'object' && ('confirm' in u || 'choose' in u) ? null : u)); if (mode !== 'auto') toast('Got it. Changing direction…'); }
    try {
      const r = await fetchT(`/api/lessons/${encodeURIComponent(meta.id)}/steer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, text, step: Math.max(0, stepRef.current), ...(confirm ? { confirm: true } : {}) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (mode === 'auto') p.releaseHold(false);
        if (j.code === 'guest_limit') { toast(j.why ? `${j.why} Sign in to keep going.` : j.error); return; }
        if (r.status === 402) { router.push('/credits?wall=1'); return; }
        toast(j.error || 'Couldn\u2019t change direction. Try again.');
        return;
      }
      if (j.kind === 'question') { T('ask'); p.ask(text); return; }
      if (j.kind === 'confirm') { setSteerUi({ confirm: text, mode }); return; }
      if (j.kind === 'unclear' && mode === 'auto') { setSteerUi({ choose: text }); return; }
      if (mode === 'auto') p.releaseHold(false);
      if (j.kind === 'unclear') { setSteerUi('direction'); return; }
      if (j.kind === 'unrelated') { setSteerUi({ newTopic: text }); return; }
      setSteerUi(null);
      T(mode === 'continue' ? 'step' : 'seek');
      if (mode === 'auto') toast('Got it. Changing direction…');
      if (j.copy) toast('This is your own copy. The library lesson stays as it is.');
      router.replace(`/l/${encodeURIComponent(j.id)}?live=1&step=${j.step}&r=${Date.now()}`);
    } catch {
      if (mode === 'auto') p.releaseHold(false);
      toast('Couldn\u2019t reach Creide. Try again.');
    } finally { setSteering(false); }
  };
  /** Typed or spoken ask: the small model decides what they meant before anything is answered or changed. */
  const askOrSteer = async (text: string) => {
    const p = P();
    if (!p) return;
    if (config?.mode !== 'full' || (typeof navigator !== 'undefined' && !navigator.onLine)) { T('ask'); p.ask(text); return; }
    try {
      const r = await fetchT(`/api/lessons/${encodeURIComponent(meta?.id || id)}/triage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text, step: Math.max(0, stepRef.current) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { if (r.status === 401 || r.status === 400 || r.status === 429) { toast(j.error || 'Try again in a moment.'); p.releaseHold(true); return; } setSteerUi({ choose: text }); return; }
      if (j.intent === 'question') { T('ask'); p.ask(text); return; }
      if (j.intent === 'direction') {
        const note = j.cost ? (j.copy ? 'This lesson is shared, so you\u2019d get your own copy. It uses one of today\u2019s lessons.' : 'It uses one of today\u2019s lessons.') : j.copy ? 'You\u2019d get your own copy. The original stays as it is.' : '';
        setSteerUi({ dir: { text, say: String(j.say || ''), note } });
        return;
      }
      if (j.intent === 'new_topic') { setSteerUi({ topic: { say: String(j.say || ''), topic: String(j.topic || text) } }); return; }
      setSteerUi({ choose: text });
    } catch { setSteerUi({ choose: text }); }
  };

  /* quiet signals: steps reached, the end, failures */
  const cardKind = view?.card?.kind;
  useEffect(() => { const s = view?.step ?? -1; stepRef.current = s; if (s >= 0) trk.current?.step(s); }, [view?.step]);
  // a preview card sits on top of the demo lesson: keep the lesson itself quiet underneath
  useEffect(() => { if (pv && PREVIEW_CARDS(pv, 2) && view && !view.paused) P()?.pause(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pv, view?.paused]);
  // the funnel: how long a new lesson took to start, from the tap on Home to step 1 playing
  useEffect(() => {
    if (!meta || (view?.step ?? -1) < 0) return;
    try {
      const k = 'chalk_t0_' + meta.id;
      const t0 = Number(sessionStorage.getItem(k) || 0);
      if (t0) { sessionStorage.removeItem(k); mark('wait', { lesson: meta.id, ms: Date.now() - t0 }); }
    } catch { /* ignore */ }
  }, [meta, view?.step]);
  // resume at the exact spot inside the step (from My lessons)
  const fracDone = useRef(startFrac < 0.03);
  useEffect(() => {
    if (fracDone.current || view?.step !== startAt) return;
    fracDone.current = true;
    setTimeout(() => P()?.seek(startAt, startFrac), 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.step]);
  // leaving part way: remember the exact spot for My lessons
  const spot = useRef<{ step: number; frac: number; ended: boolean }>({ step: -1, frac: 0, ended: false });
  useEffect(() => { if (view) spot.current = { step: view.step, frac: view.progress?.[view.step] ?? 0, ended: view.card?.kind === 'end' }; }, [view]);
  useEffect(() => {
    if (!meta) return;
    const save = () => { const s = spot.current; if (s.step >= 0 && !s.ended && s.frac > 0.03) saveResume({ id: meta.slug || meta.id, title: meta.title, step: s.step, frac: s.frac }); };
    const hide = () => { if (document.hidden) save(); };
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', hide);
    return () => { save(); window.removeEventListener('pagehide', save); document.removeEventListener('visibilitychange', hide); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);
  useEffect(() => {
    if (cardKind === 'end') { trk.current?.complete().then((r) => r && setRate(true)); if (meta) mark('done', { lesson: meta.id }); }
    if (cardKind === 'error' && view?.card?.kind === 'error' && view.card.code !== 'guest_limit') trk.current?.push('fail', view.card.step ?? stepRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKind]);

  /* ---------- push to talk ---------- */
  const pttDown = useCallback((e?: React.PointerEvent | KeyboardEvent) => {
    e?.preventDefault();
    const p = P();
    if (!p || holding.current) return;
    if (config?.mode === 'full' && !me?.signedIn && !me?.guest) { toast('Sign in to ask questions.'); return; }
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
    setListen({ text: '', label: "Listening. Tap the mic when you're done.", typed: false });
    // stop by itself after a minute, in case they forget
    if (autoStop.current) clearTimeout(autoStop.current);
    autoStop.current = window.setTimeout(() => pttUpRef.current?.(), 60000);
  }, [config, me, toast]);

  const pttUp = useCallback(async () => {
    if (!holding.current) return;
    holding.current = false;
    if (autoStop.current) { clearTimeout(autoStop.current); autoStop.current = null; }
    const l = lis.current;
    lis.current = null;
    setListen((s) => (s ? { ...s, label: 'Got it' } : s));
    try {
      const text = ((await l?.stop()) || '').trim();
      if (!text) { setListen(null); toast("Didn't catch that. Tap the mic, speak, then tap it again."); P()?.releaseHold(true); return; }
      setListen({ text, label: 'Got it', typed: false });
      setTimeout(() => { setListen(null); askOrSteer(text); }, 500);
    } catch (err) {
      setListen(null);
      toast(err instanceof Error ? err.message : "Couldn't hear that.");
      P()?.releaseHold(true);
    }
  }, [toast]);
  useEffect(() => { pttUpRef.current = pttUp; }, [pttUp]);
  /** The mic: tap to start listening, tap again to send. */
  const pttTap = useCallback((e?: React.MouseEvent | KeyboardEvent) => {
    e?.preventDefault();
    if (holding.current) pttUp(); else pttDown();
  }, [pttDown, pttUp]);

  /** The X on the listening bar: throw the recording away and carry on with the lesson. */
  const pttCancel = useCallback(() => {
    if (!holding.current) return;
    holding.current = false;
    if (autoStop.current) { clearTimeout(autoStop.current); autoStop.current = null; }
    lis.current?.cancel();
    lis.current = null;
    setListen(null);
    P()?.releaseHold(true);
  }, []);
  const recording = pvMic || (!!listen && !listen.typed && listen.label.startsWith('Listening'));

  /** Keyboard button: pause and type a question instead of speaking it. */
  const typeQ = useCallback(() => {
    const p = P();
    if (!p || holding.current) return;
    if (config?.mode === 'full' && !me?.signedIn && !me?.guest) { toast('Sign in to ask questions.'); return; }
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
    T(at.i < view.step ? 'replay' : 'seek');
    p.seek(at.i, s.moved || at.i === view.step ? at.f : 0);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.code === 'Space' && !e.repeat && t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA' && t.tagName !== 'BUTTON') pttTap(e);
    };
    const up = () => undefined;
    document.addEventListener('keydown', down);
    document.addEventListener('keyup', up);
    return () => { document.removeEventListener('keydown', down); document.removeEventListener('keyup', up); };
  }, [pttTap]);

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
    if (ref) { lastTap.current = null; T('explain'); p.explain(ref); return; }
    if (g.lasso) return;
    // double-tap the left or right of the board: skip back or forward 10 seconds
    const r = svgRef.current!.getBoundingClientRect();
    const rel = (e.clientX - r.left) / r.width;
    const side = rel < 0.38 ? -1 : rel > 0.62 ? 1 : 0;
    const now = performance.now();
    const last = lastTap.current;
    if (side && last && last.side === side && now - last.t < 340) {
      lastTap.current = null;
      T(side < 0 ? 'replay' : 'seek');
      p.seekBy(side * 10);
      setSkipFx({ side, key: now });
      setTimeout(() => setSkipFx((s) => (s && s.key === now ? null : s)), 650);
    } else lastTap.current = side ? { t: now, side } : null;
  };

  /* ---------- misc ---------- */
  const share = async () => {
    const url = `${location.origin}/l/${meta?.slug || meta?.id || id}`;
    const title = view?.title || meta?.title || 'Creide';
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
  const aLabel = pv === 'aside' ? '\u201cHow do I actually earn a billion?\u201d' : v?.asideLabel || '';
  const pvCard = pv ? PREVIEW_CARDS(pv, config?.signupFree ?? 2) : null;
  const card = pvCard ?? v?.card;
  const ns = needStart && !pvCard;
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
            {!listen.typed && <div className="lh"><span>{listen.label}</span></div>}
            {listen.typed ? (
              <form onSubmit={(e) => { e.preventDefault(); const t = listen.text.trim(); setListen(null); if (t) askOrSteer(t); else P()?.releaseHold(true); }}>
                <textarea autoFocus rows={1} value={listen.text} ref={(t) => { if (t) { t.style.height = 'auto'; t.style.height = Math.min(168, Math.max(24, t.scrollHeight)) + 'px'; } }} onChange={(e) => setListen({ ...listen, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') cancelTyped(); else if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} placeholder="Ask about this step" aria-label="Your question" enterKeyHint="send" />
                <button type="button" className="round" aria-label="Cancel" onClick={cancelTyped}><Icon name="close" /></button>
                <button className="round silver" aria-label="Ask"><Icon name="send" /></button>
              </form>
            ) : <div className="q">{listen.text}</div>}
          </div>
        )}
        {((card && card.kind !== 'wait') || ns || !meta) && (
          <div className="ov">
            <div className="card">
              {!meta && <><h3>One moment</h3><p>Opening the lesson <span className="dots"><i /><i /><i /></span></p></>}
              {meta && needStart && (
                <>
                  <h3>{meta.title}</h3>
                  <div className="row"><button className="btn pri" onClick={() => { unlockAudio(); setNeedStart(false); P()?.start(); }}>Play</button></div>
                </>
              )}
              {!ns && card?.kind === 'recap' && (
                <>
                  <h3>Recap</h3>
                  <p className="small">Chapter {card.chapter + 1}{card.title ? ` · ${card.title}` : ''}</p>
                  <ol>{card.items.map((t, i) => <li key={i} className={i === card.cur ? 'cur' : ''}>{sub(t)}</li>)}</ol>
                  <div className="row">
                    {card.last ? (
                      <>
                        <button className="btn" onClick={() => { T('replay'); setRate(false); P()?.jump(0); }}>Watch again</button>
                        <button className="btn" onClick={() => P()?.recapContinue()}>Finish</button>
                        <button className="btn pri" onClick={() => setSteerUi('continue')}>Keep going</button>
                      </>
                    ) : (
                      <>
                        <button className="btn" onClick={() => { T('replay'); P()?.recapReplay(); }}>Replay</button>
                        <button className="btn pri" onClick={() => P()?.recapContinue()}>Continue</button>
                      </>
                    )}
                  </div>
                </>
              )}
              {!ns && card?.kind === 'qdone' && (
                <>
                  <h3>{card.title || 'Question done'}</h3>
                  <p>{qDone.includes(card.chapter) ? 'Marked done.' : 'Ask a follow-up about this question any time. Nothing else opens until you choose.'}</p>
                  <div className="row">
                    <button className="btn" onClick={() => { T('replay'); P()?.qReplay(); }}>Watch again</button>
                    <button className="btn" onClick={() => typeQ()}>Ask about it</button>
                  </div>
                  <div className="row">
                    <button className="btn" onClick={() => { const n = qDone.includes(card.chapter) ? qDone : [...qDone, card.chapter]; setQDone(n); try { localStorage.setItem('chalk_qdone_' + meta?.id, JSON.stringify(n)); } catch { /* ignore */ } }}>{qDone.includes(card.chapter) ? 'Done' : 'Mark done'}</button>
                    <button className="btn pri" onClick={() => setOutlineOpen(true)}>Next question</button>
                  </div>
                </>
              )}
              {!ns && card?.kind === 'break' && (
                <>
                  <h3>Good place to pause</h3>
                  <p>{card.long ? "You've been at it a while. A proper break helps it stick." : 'A few minutes away helps it settle.'} Your place is saved.</p>
                  <div className="row">
                    <button className="btn" onClick={() => P()?.breakStop()}>Take a break</button>
                    <button className="btn pri" onClick={() => P()?.breakGo()}>Keep going</button>
                  </div>
                </>
              )}
              {!ns && card?.kind === 'end' && (
                <>
                  <h3>That&rsquo;s the lesson</h3>
                  {card.live && <p>{meta?.hidden || pv === 'end_copy' ? (pv === 'end_copy' || meta?.hiddenReason === 'personal' ? 'Saved to My lessons.' : 'This topic stays private, so it isn\u2019t added to the public library.') : 'Your lesson is saved to the library.'}</p>}
                  {me?.guest || pv === 'end_guest' ? (
                    <>
                      <p>Sign in to keep this lesson and get {perDayText} every day.</p>
                      <button className="btn pri gbtn" style={{ width: '100%', height: 52, marginTop: 6 }} onClick={signIn} disabled={gBusy}>{gBusy ? 'One moment…' : <><GoogleG />Continue with Google</>}</button>
                      <AgreeLine style={{ marginTop: 6 }} />
                      <div className="row">
                        <button className="btn" onClick={() => router.push('/')}>End</button>
                      </div>
                    </>
                  ) : (
                  <div className="row">
                    <button className="btn" onClick={share}>Share</button>
                    <button className="btn pri" onClick={() => router.push('/')}>End</button>
                  </div>
                  )}
                  {(rate || pv === 'rate') && meta && <RatePanel lesson={meta.id} step={stepRef.current} />}
                </>
              )}
              {!ns && card?.kind === 'error' && (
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
                      {card.step > 0 && !['busy_upgrade', 'busy_guest', 'guest_limit'].includes(card.code) && <button className="btn" onClick={() => { T('replay'); P()?.seek(card.step! - 1, 0); }}>Replay step {card.step}</button>}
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
              {!ns && card?.kind === 'unfinished' && (
                <>
                  <h3>{card.message}</h3>
                  <p>This is everything written so far. It isn&rsquo;t in the library until it&rsquo;s finished.</p>
                  <div className="row">
                    {card.step > 0 && <button className="btn" onClick={() => { T('replay'); setRate(false); P()?.jump(0); }}>Watch again</button>}
                    <button className="btn" onClick={back}>Back</button>
                    <button className="btn pri" onClick={() => { location.href = `/l/${encodeURIComponent(meta?.id || id)}?finish=1&step=${card.step}`; }}>Finish this lesson</button>
                  </div>
                </>
              )}
              {!ns && card?.kind === 'askfail' && (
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
      {(v?.asideLabel || pv === 'aside') && (
        <div className={'asidebar' + (aLabel.startsWith('\u201c') ? ' only' : '')}>{!aLabel.startsWith('\u201c') && <span>{aLabel}</span>}<button onClick={() => P()?.skipAside()}>Back to lesson</button></div>
      )}
      <div className={'cap' + (v?.captionAside ? ' aside' : '')} aria-live="polite">{v?.caption}</div>
      <div className="status">
        <button className="sk" aria-label="Previous step" onClick={() => { T('replay'); P()?.prevStep(); }} disabled={!v || v.step < 0}><Icon name="prev" /></button>
        <span className="sl">{v?.statusLeft}</span>
        <span className="stream">{v?.statusRight === 'last' && 'Last step'}</span>
        <button className="sk" aria-label="Next step" disabled={!v || v.step < 0 || v.step + 1 >= v.stepCount}
          onClick={() => { if (P()?.nextStep() === false) toast('Not ready yet'); else T('seek'); }}><Icon name="next" /></button>
      </div>
      <div className={'ctrl' + (recording ? ' rec' : '')}>
        <div className="ctrl-main" aria-hidden={recording}>
        <button className="round" aria-label={v?.paused ? 'Play' : 'Pause'} onClick={() => P()?.togglePlay()}><Icon name={v?.paused ? 'play' : 'pause'} /></button>
        <button className="tb" onClick={() => { T('simpler'); P()?.simpler(); }} disabled={!v || v.step < 0}>Simpler</button>
        <button
          className={'round silver ptt' + (listen && !listen.typed ? ' live' : '')} aria-label={listen && !listen.typed ? 'Stop and send your question' : 'Ask a question'} aria-pressed={!!(listen && !listen.typed)}
          onClick={pttTap} onContextMenu={(e) => e.preventDefault()}
        ><Icon name="mic" /></button>
        <button className="tb" onClick={() => setOutlineOpen(true)}>Outline</button>
        <button className="round" aria-label="Type a question" onClick={typeQ} disabled={!v || v.step < 0}><Icon name="keyboard" /></button>
        </div>
        {recording && <MicBar level={() => (pvMic ? Math.abs(Math.sin(Date.now() / 260)) * (0.3 + Math.random() * 0.6) : lis.current?.level() ?? 0)} onStop={pvMic ? () => setPvMic(false) : pttTap} onCancel={pvMic ? () => setPvMic(false) : pttCancel} />}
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
      {steering && <div className="ov" style={{ zIndex: 60 }}><div className="card"><h3>Changing direction</h3><p>One moment <span className="dots"><i /><i /><i /></span></p></div></div>}
      {steerUi === 'direction' && <DirectionSheet busy={steering} onClose={() => setSteerUi(null)} onPick={(t) => steer(t, 'redirect')} />}
      {steerUi === 'continue' && <ContinueSheet busy={steering} onClose={() => setSteerUi(null)} onPick={(t) => steer(t, 'continue')} />}
      {steerUi && typeof steerUi === 'object' && 'choose' in steerUi && <ChooseSheet text={steerUi.choose} busy={steering} onClose={() => { setSteerUi(null); P()?.releaseHold(false); }} onAnswer={() => { const t = steerUi.choose; setSteerUi(null); T('ask'); P()?.ask(t); }} onChange={() => steer(steerUi.choose, 'redirect')} />}
      {steerUi && typeof steerUi === 'object' && 'confirm' in steerUi && <ConfirmCostSheet busy={steering} onClose={() => { setSteerUi(null); P()?.releaseHold(false); }} onGo={() => steer(steerUi.confirm, steerUi.mode === 'auto' ? 'redirect' : steerUi.mode, true)} />}
      {steerUi && typeof steerUi === 'object' && 'dir' in steerUi && <DirectionCard say={steerUi.dir.say} note={steerUi.dir.note} busy={steering} onClose={() => { setSteerUi(null); P()?.releaseHold(true); }} onGo={() => steer(steerUi.dir.text, 'redirect', true)} />}
      {steerUi && typeof steerUi === 'object' && 'topic' in steerUi && <TopicCard say={steerUi.topic.say} onClose={() => { setSteerUi(null); P()?.releaseHold(true); }} onGo={() => (pv ? setSteerUi(null) : router.push(`/?go=1&q=${encodeURIComponent(steerUi.topic.topic)}`))} />}
      {steerUi && typeof steerUi === 'object' && 'newTopic' in steerUi && <NewTopicSheet text={steerUi.newTopic} onClose={() => setSteerUi(null)} onNew={() => router.push(`/?q=${encodeURIComponent(steerUi.newTopic)}`)} />}
      {report && meta && <ReportSheet lesson={meta.id} step={v?.step ?? null} onClose={() => setReport(false)} />}
      <OutlineSheet open={outlineOpen} rows={(v?.rows || []).map((r) => (meta?.solve && qDone.includes(r.chapter) ? { ...r, chapterTitle: `${r.chapterTitle} (done)` } : r))} onClose={() => setOutlineOpen(false)}
        onReport={config?.mode === 'full' && meta ? () => { setOutlineOpen(false); P()?.pause(); setReport(true); } : undefined}
        onRedirect={config?.mode === 'full' && meta && config.ai && meta.id !== 'about' ? () => { setOutlineOpen(false); P()?.pause(); setSteerUi('direction'); } : undefined}
        onPick={(i) => {
          setOutlineOpen(false);
          const row = v?.rows[i];
          if (v && v.step < 0 && v.live) { toast('Step 1 starts in a moment'); return; }
          if (row && row.state === 'prep') toast(`Step ${i + 1} is still being written. It'll start when it's ready.`);
          if (v) T(i < v.step ? 'replay' : 'seek');
          P()?.jump(i);
        }}
      />
    </section>
  );
}
