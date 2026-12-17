'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { useApp } from '@/lib/client/app';
import { ced, getJson, money, useKept } from '@/lib/client/admin';

interface Group { n: number; finished: number | null; waitMs: number | null; errors: number | null; signedIn: number | null; thumbsUp: number | null; rated: number; topics: { name: string; n: number }[]; ai: { name: string; n: number }[] }
interface Overview {
  days: number;
  people: { total: number; guest: number; converted: number; direct: number; active7: number; newInWindow: number };
  funnel: { key: string; label: string; n: number }[]; funnelReady: boolean; funnelPeople: number;
  compare: { stayed: Group; left: Group };
  money: { revToday: number; rev7: number; spendToday: number };
}

const p = (x: number | null) => (x == null ? '—' : `${x}%`);
const secs = (ms: number | null) => (ms == null ? '—' : ms < 60000 ? `${Math.round(ms / 1000)} s` : `${(ms / 60000).toFixed(1)} min`);
const names = (l: { name: string; n: number }[]) => (l.length ? l.map((x) => `${x.name} (${x.n})`).join(', ') : '—');

/** Owner testing switch: which AI writes your own lessons, questions, Explain and Simpler. Nobody else is affected. */
function AiSwitch() {
  const { toast } = useApp();
  const [v, setV] = useState<{ mode: string; gemini: boolean; claude: boolean } | null>(null);
  useEffect(() => { fetch('/api/admin/ai', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j.mode) setV(j); }).catch(() => {}); }, []);
  if (!v) return null;
  const pick = async (mode: string) => {
    const r = await fetch('/api/admin/ai', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'Could not change it.'); return; }
    setV({ ...v, mode });
    toast(mode === 'auto' ? 'Your lessons: Gemini, then Claude when busy.' : mode === 'gemini' ? 'Your lessons: Gemini only.' : 'Your lessons: Claude Haiku only.');
  };
  const opts: [string, string, boolean][] = [['auto', 'Auto', true], ['gemini', 'Gemini only', v.gemini], ['claude', 'Claude only', v.claude]];
  return (
    <>
      <h2 className="adm-h">AI for your own lessons</h2>
      <p className="muted adm-pad" style={{ marginTop: 0, fontSize: 13 }}>For testing. Nobody else is affected.</p>
      <div className="seg adm-seg" role="radiogroup" aria-label="AI for your own lessons">
        {opts.map(([k, label, ok]) => (
          <button key={k} role="radio" aria-checked={v.mode === k} className={v.mode === k ? 'sel' : ''} disabled={!ok} onClick={() => pick(k)}>{label}</button>
        ))}
      </div>
    </>
  );
}

export default function AdminOverview() {
  const [days, setDays] = useKept<number>('ov_days', 30);
  const [d, setD] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { setD(null); setErr(''); getJson<Overview>('/api/admin/overview?days=' + days).then(setD, (e) => setErr(e.message)); }, [days]);
  const top = d ? Math.max(1, ...d.funnel.map((f) => f.n)) : 1;
  return (
    <AdminShell>
      {err ? <p className="err adm-pad">{err}</p> : !d ? <Loading /> : (
        <>
          <h2 className="adm-h">People</h2>
          <div className="adm-grid">
            <div className="adm-card"><b>{d.people.total}</b><span>people in all</span></div>
            <div className="adm-card"><b>{d.people.active7}</b><span>here in the last 7 days</span></div>
            <div className="adm-card"><b>{d.people.direct}</b><span>signed in straight away</span></div>
            <div className="adm-card"><b>{d.people.converted}</b><span>started as a guest, then signed in</span></div>
            <div className="adm-card"><b>{d.people.guest}</b><span>guests who never signed in</span></div>
            <div className="adm-card"><b>{d.people.newInWindow}</b><span>new in the last {d.days} days</span></div>
            <div className="adm-card"><b>{ced(d.money.revToday)}</b><span>paid today · {ced(d.money.rev7)} this week</span></div>
            <div className="adm-card"><b>{money(d.money.spendToday)}</b><span>AI spend today</span></div>
          </div>
          <p className="muted adm-pad" style={{ fontSize: 13 }}>A guest who signs in counts as one person. Guest logins that never started a lesson aren&rsquo;t counted. <Link href="/admin/users" style={{ color: 'var(--ink)' }}>See everyone</Link></p>

          <h2 className="adm-h">Funnel</h2>
          <div className="seg adm-seg" role="radiogroup" aria-label="Time window">
            {[7, 30, 90].map((n) => <button key={n} role="radio" aria-checked={days === n} className={days === n ? 'sel' : ''} onClick={() => setDays(n)}>Last {n} days</button>)}
          </div>
          {!d.funnelReady ? <p className="muted adm-pad">Run the 0014 migration to start counting.</p> : (
            <>
              <ul className="funnel">
                {d.funnel.map((f, i) => {
                  const prev = i ? d.funnel[i - 1].n : 0;
                  return (
                    <li key={f.key}>
                      <i style={{ width: `${(f.n / top) * 100}%` }} />
                      <span>{f.label}</span>
                      <span>{f.n}{i && prev ? ` · ${Math.round((f.n / prev) * 100)}%` : ''}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="muted adm-pad" style={{ fontSize: 13 }}>{d.funnelPeople} people seen in the last {d.days} days, counted from this update on. Some skip steps: people who open the app directly never see the website, so a step can be bigger than the one above it.</p>

              <h2 className="adm-h">Who comes back, and who leaves</h2>
              <table className="cmp">
                <thead><tr><th /><th>Came back</th><th>Never came back</th></tr></thead>
                <tbody>
                  <tr><td>People</td><td>{d.compare.stayed.n}</td><td>{d.compare.left.n}</td></tr>
                  <tr><td>Finished a lesson</td><td>{p(d.compare.stayed.finished)}</td><td>{p(d.compare.left.finished)}</td></tr>
                  <tr><td>Wait before step 1 (typical)</td><td>{secs(d.compare.stayed.waitMs)}</td><td>{secs(d.compare.left.waitMs)}</td></tr>
                  <tr><td>Hit an error</td><td>{p(d.compare.stayed.errors)}</td><td>{p(d.compare.left.errors)}</td></tr>
                  <tr><td>Thumbs up</td><td>{p(d.compare.stayed.thumbsUp)}{d.compare.stayed.rated ? ` of ${d.compare.stayed.rated}` : ''}</td><td>{p(d.compare.left.thumbsUp)}{d.compare.left.rated ? ` of ${d.compare.left.rated}` : ''}</td></tr>
                  <tr><td>Signed in</td><td>{p(d.compare.stayed.signedIn)}</td><td>{p(d.compare.left.signedIn)}</td></tr>
                  <tr><td>First topics</td><td>{names(d.compare.stayed.topics)}</td><td>{names(d.compare.left.topics)}</td></tr>
                  <tr><td>AI for the first lesson</td><td>{names(d.compare.stayed.ai)}</td><td>{names(d.compare.left.ai)}</td></tr>
                </tbody>
              </table>
              <p className="muted adm-pad" style={{ fontSize: 13 }}>People who started a lesson at least 2 days ago. &ldquo;Came back&rdquo; means they opened Creide again on a later day.</p>
            </>
          )}
          <AiSwitch />
        </>
      )}
    </AdminShell>
  );
}
