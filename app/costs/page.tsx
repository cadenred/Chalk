'use client';
import { useEffect, useState } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';

interface Costs {
  days: number; lessons: number; geminiPriced: boolean;
  perLesson: { usd: number; tokens: number; thinking: number; ttsChars: number };
  perAsk: { n: number; usd: number };
  byKind: Record<string, { usd: number; input: number; output: number; thinking: number; cached: number; tts: number; calls: number }>;
}

const n0 = (x: number) => Math.round(x).toLocaleString();
const money = (x: number) => (x > 0 && x < 0.001 ? '<$0.001' : `$${x.toFixed(x < 1 ? 3 : 2)}`);
/** Rough rate for showing cedis next to dollars. */
const GHS_PER_USD = 15;

/** Owner only: what lessons and questions really cost, from the usage log. */
export default function CostsPage() {
  const { me } = useApp();
  const [c, setC] = useState<Costs | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!me?.unlimited) return;
    fetch('/api/costs', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) setErr(j.error || 'Could not load.'); else setC(j); })
      .catch(() => setErr('Could not load.'));
  }, [me]);
  return (
    <main className="screen page" aria-label="Costs">
      <Menu />
      <div className="bar"><b>Costs</b></div>
      {!me ? null : !me.unlimited ? <p className="muted" style={{ margin: 20 }}>Owners only.</p> : err ? <p className="err" style={{ margin: 20 }}>{err}</p> : !c ? <p className="muted" style={{ margin: 20 }}>Loading <span className="dots"><i /><i /><i /></span></p> : (
        <>
          <div className="acct">
            <div className="nums">
              <div><b>{money(c.perLesson.usd)}</b><span>per lesson</span></div>
              <div><b>{money(c.perAsk.usd)}</b><span>per question</span></div>
            </div>
          </div>
          <ul className="rules">
            <li><span>Lessons measured</span><span>{c.lessons} in {c.days} days</span></li>
            <li><span>Per lesson in cedis</span><span>≈ GH₵ {(c.perLesson.usd * GHS_PER_USD).toFixed(2)}</span></li>
            <li><span>Tokens per lesson</span><span>{n0(c.perLesson.tokens)}</span></li>
            <li><span>Thinking tokens per lesson</span><span>{n0(c.perLesson.thinking)}</span></li>
            <li><span>Voice characters per lesson</span><span>{n0(c.perLesson.ttsChars)}</span></li>
            <li><span>Questions asked</span><span>{c.perAsk.n}</span></li>
          </ul>
          <h2 className="sec">By kind</h2>
          <ul className="rules">
            {Object.entries(c.byKind).sort((a, b) => b[1].usd - a[1].usd).map(([k, v]) => (
              <li key={k}><span>{k} · {v.calls} calls</span><span>{money(v.usd)} · {n0(v.input + v.cached)} in · {n0(v.output + v.thinking)} out{v.tts ? ` · ${n0(v.tts)} chars` : ''}</span></li>
            ))}
          </ul>
          {!c.geminiPriced && <p className="muted" style={{ margin: '14px 20px 40px' }}>Gemini calls count as $0 on the free tier.</p>}
        </>
      )}
    </main>
  );
}
