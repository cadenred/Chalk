'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';
import { startListening, type Listening } from '@/lib/client/mic';
import { unlockAudio } from '@/lib/player/voice';

interface Hit { id: string; title: string; score?: number }

function Home() {
  const { config, me, refreshMe, toast } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const [hit, setHit] = useState<Hit | null>(null);
  const [listening, setListening] = useState(false);
  const [sheet, setSheet] = useState<{ text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const lis = useRef<Listening | null>(null);

  useEffect(() => { if (sp.get('new') || sp.get('q')) ta.current?.focus(); }, [sp]);

  // grow the textarea
  useEffect(() => {
    const t = ta.current;
    if (!t) return;
    t.style.height = '24px';
    t.style.height = Math.min(96, t.scrollHeight) + 'px';
  }, [q]);

  // "already in the library" check while typing
  useEffect(() => {
    const text = q.trim();
    if (text.length < 4) { setHit(null); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch('/api/lessons?q=' + encodeURIComponent(text), { signal: ctl.signal }).then((r) => r.json()).then((j) => {
        const top = (j.items as Hit[] | undefined)?.[0];
        setHit(top && (top.score ?? 0) >= 0.5 ? top : null);
      }).catch(() => {});
    }, 350);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  async function ask(text: string) {
    text = text.trim();
    if (!text) { ta.current?.focus(); return; }
    if (config && !config.ai) { toast('New lessons need the AI key. The library and demo still work.'); return; }
    if (config?.mode === 'full') {
      const m = me ?? (await refreshMe());
      if (!m?.signedIn) { router.push('/login?next=' + encodeURIComponent('/?q=' + text)); return; }
      setSheet({ text });
      return;
    }
    start(text);
  }

  async function start(text: string) {
    setBusy(true);
    unlockAudio();
    try {
      const r = await fetch('/api/lessons', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: text }) });
      const j = await r.json().catch(() => ({ error: `The server had a problem (error ${r.status}).` }));
      if (r.status === 402) { router.push('/credits?wall=1'); return; }
      if (r.status === 401) { router.push('/login?next=' + encodeURIComponent('/?q=' + text)); return; }
      if (!r.ok) { toast(j.error || 'Could not start that lesson.'); return; }
      refreshMe();
      router.push(`/l/${j.id}?live=1`);
    } catch {
      toast("Can't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
      setSheet(null);
    }
  }

  async function mic() {
    if (q.trim()) { ask(q); return; }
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
    if (!l) { toast('Voice input is not available in this browser. Type instead.'); ta.current?.focus(); return; }
    lis.current = l;
    setListening(true);
  }

  const has = !!q.trim();
  const left = me?.unlimited ? Infinity : me?.freeLessons ?? 0, credits = me?.credits ?? 0;
  return (
    <main className="screen home">
      <Menu />
      <div className="center">
        <div className="mark">chalk</div>
        <form className="ask" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <textarea
            id="q" ref={ta} rows={1} value={q} placeholder={listening ? 'Listening…' : 'Ask anything'} aria-label="Your question"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q); } }}
          />
          <button type="button" className={'round silver' + (listening ? ' live' : '')} aria-label={has ? 'Ask' : listening ? 'Stop listening' : 'Speak your question'} onClick={mic} disabled={busy}>
            <Icon name={has ? 'send' : 'mic'} />
          </button>
        </form>
        <button className={'libhit' + (hit ? ' on' : '')} onClick={() => hit && router.push(`/l/${hit.id}`)} tabIndex={hit ? 0 : -1}>
          Already in the library. Watch it now
        </button>
      </div>

      {sheet && (
        <>
          <div className="scrim" onClick={() => setSheet(null)} />
          <div className="sheet" role="dialog" aria-label="New lesson">
            <div className="grab" />
            <h3>&ldquo;{sheet.text}&rdquo;</h3>
            <p className="muted">
              {me?.unlimited ? 'Unlimited on your account.' : left > 0 ? `Uses 1 of your ${left} free lesson${left > 1 ? 's' : ''}.` : credits > 0 ? `Uses 1 of your ${credits} credits.` : "You're out of lessons. Top up to start this one."}
            </p>
            <div className="row">
              <button className="btn" onClick={() => setSheet(null)}>Cancel</button>
              {left > 0 || credits > 0 ? (
                <button className="btn pri" disabled={busy} onClick={() => start(sheet.text)}>{busy ? 'Starting…' : 'Start lesson'}</button>
              ) : (
                <button className="btn pri" onClick={() => router.push('/credits?wall=1')}>Top up</button>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  );
}

export default function Page() {
  return <Suspense><Home /></Suspense>;
}
