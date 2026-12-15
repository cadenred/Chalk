'use client';
import { useRef, useState } from 'react';
import { AdminShell } from '@/components/admin/AdminShell';
import { SWEEP_TOPICS } from '@/lib/sweep-topics';

interface R { kinds?: string; imgs?: string[]; hasMath?: boolean; ok: boolean; error?: string; title?: string; redone?: boolean; paths?: number; photos?: number; texts?: number; plain?: boolean; ms: number; svg?: string; say?: string }

/** Owner-only: write the first step of ~45 varied topics with the real AI and look at every board. Saves nothing, makes no speech. */
export default function AdminSweep() {
  const [ai, setAi] = useState<'claude' | 'gemini'>('claude');
  const [res, setRes] = useState<Record<number, R | 'busy'>>({});
  const [running, setRunning] = useState(false);
  const stop = useRef(false);
  const one = async (i: number) => {
    setRes((r) => ({ ...r, [i]: 'busy' }));
    try {
      const r = await fetch('/api/admin/sweep', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: SWEEP_TOPICS[i][1], ai }) });
      const j = (await r.json().catch(() => ({}))) as R & { error?: string };
      setRes((x) => ({ ...x, [i]: r.ok ? j : { ok: false, error: j.error || 'Failed', ms: 0 } }));
    } catch { setRes((x) => ({ ...x, [i]: { ok: false, error: 'Network error', ms: 0 } })); }
  };
  const runAll = async () => {
    stop.current = false; setRunning(true);
    const todo = SWEEP_TOPICS.map((_, i) => i).filter((i) => { const r = res[i]; return !r || r === 'busy' || !r.ok; });
    let next = 0;
    const worker = async () => { while (!stop.current && next < todo.length) await one(todo[next++]); };
    await Promise.all([worker(), worker()]);
    setRunning(false);
  };
  const done = Object.values(res).filter((r) => r && r !== 'busy').length;
  const plain = Object.values(res).filter((r) => r && r !== 'busy' && r.plain).length;
  return (
    <AdminShell title="Sweep">
      <p className="muted adm-pad" style={{ fontSize: 13 }}>Writes the first step of {SWEEP_TOPICS.length} varied topics with the real AI so you can look at every board before users do. Nothing is saved and no speech is made. Haiku costs about 2 cents a topic; Gemini uses its free allowance. Photos are not drawn here.</p>
      <div className="seg adm-seg" role="radiogroup" aria-label="AI for the sweep">
        {(['claude', 'gemini'] as const).map((k) => <button key={k} role="radio" aria-checked={ai === k} className={ai === k ? 'sel' : ''} disabled={running} onClick={() => setAi(k)}>{k === 'claude' ? 'Claude Haiku' : 'Gemini'}</button>)}
      </div>
      <div className="adm-pad" style={{ display: 'flex', gap: 10, alignItems: 'center', margin: '12px 0' }}>
        <button className="btn" onClick={running ? () => { stop.current = true; } : runAll}>{running ? 'Stop' : done ? 'Run the rest' : 'Run sweep'}</button>
        <span className="muted" style={{ fontSize: 13 }}>{done} of {SWEEP_TOPICS.length} done{plain ? `, ${plain} look plain` : ''}</span>
      </div>
      <div className="sweep-grid">
        {SWEEP_TOPICS.map(([g, t], i) => {
          const r = res[i];
          return (
            <figure key={t} className="sweep-card">
              <div className="sweep-pic">
                {r === 'busy' ? <span className="muted">writing…</span> : r && r.ok && r.svg ? <div dangerouslySetInnerHTML={{ __html: r.svg }} /> : r ? <span className="err">{r.error}</span> : <button className="btn" onClick={() => one(i)}>Run</button>}
              </div>
              <figcaption>
                <b>{t}</b>
                <span className="muted">{g}{r && r !== 'busy' && r.ok ? ` · ${r.kinds || 'nothing'}${r.imgs?.length ? ` (photo of ${r.imgs.join(', ')})` : ''}${r.hasMath ? ' (+ formulas)' : ''}${r.redone ? ' · redrawn' : ''}${r.plain ? ' · PLAIN' : ''} · ${Math.round(r.ms / 1000)} s` : ''}</span>
                {r && r !== 'busy' && r.ok && r.say ? <span className="muted">{r.say}</span> : null}
              </figcaption>
            </figure>
          );
        })}
      </div>
    </AdminShell>
  );
}
