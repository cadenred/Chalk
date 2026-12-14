'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { GuestFails } from '@/components/GuestFails';
import { useApp } from '@/lib/client/app';

interface LessonRow { id: string; title: string; hidden: boolean; steps: number | null; viewers: number; completion: number; dropStep: number | null; dropCount: number; simpler: number; asks: number; replays: number; seeks: number; up: number; down: number; reports: number; fails: number }
interface StepRow { lesson: string; title: string; step: number; drop: number; simpler: number; asks: number; replays: number }
interface Item { id: number; kind: string; lesson: string | null; title: string | null; step: number | null; up: boolean | null; reasons: string[]; body: string | null; done: boolean; at: string }
interface Data {
  days: number;
  summary: { viewers: number; completion: number; up: number; down: number; retention: number | null; cohort: number; buyers: number; repeat: number };
  lessons: LessonRow[]; steps: StepRow[]; flagged: { id: string; title: string }[]; items: Item[];
}

const pct = (x: number | null) => (x == null ? '–' : `${Math.round(x * 100)}%`);
const KIND: Record<string, string> = { rating: 'Thumbs down', report: 'Problem report', help: 'Message from Help', pass_lapse: 'Pass ended', lesson_fail: 'Lesson failed' };
const ago = (iso: string) => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const open = (id: string, step?: number | null) => `/l/${encodeURIComponent(id)}${step != null && step >= 0 ? `?step=${step}` : ''}`;

/** Owner only: what people actually do in lessons, and everything they told us. Worst first. */
export function FeedbackView() {
  const { me, toast } = useApp();
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [show, setShow] = useState<'open' | 'all'>('open');
  const load = useCallback(() => {
    fetch('/api/admin/feedback', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) setErr(j.error || 'Could not load.'); else setD(j); })
      .catch(() => setErr('Could not load.'));
  }, []);
  useEffect(() => { if (me?.unlimited) load(); }, [me, load]);
  const act = async (body: object, ok: string) => {
    const r = await fetch('/api/admin/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'That didn’t work.'); return; }
    toast(ok); load();
  };
  const del = async (id: string) => {
    if (!confirm('Delete this lesson for everyone?')) return;
    const r = await fetch(`/api/admin/library/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (!r.ok) { toast('Couldn’t delete it.'); return; }
    toast('Deleted.'); load();
  };

  if (!me) return null;
  if (!me.unlimited) return <p className="muted" style={{ margin: 20 }}>Owners only.</p>;
  if (err) return <p className="err" style={{ margin: 20 }}>{err}</p>;
  if (!d) return <p className="muted" style={{ margin: 20 }}>Loading <span className="dots"><i /><i /><i /></span></p>;
  const s = d.summary;
  const items = d.items.filter((i) => show === 'all' || !i.done);
  return (
    <div className="adm-pad">
      <div className="nums">
        <div><b>{pct(s.completion)}</b><span>finish lessons</span></div>
        <div><b>{pct(s.retention)}</b><span>back within 7 days</span></div>
      </div>
      <div className="nums" style={{ marginTop: 0 }}>
        <div><b>{s.up}/{s.down}</b><span>thumbs up / down</span></div>
        <div><b>{s.repeat}/{s.buyers}</b><span>bought again / bought</span></div>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: '0 6px' }}>Last {d.days} days · {s.viewers} people watched. &ldquo;Back within 7 days&rdquo; means a second new lesson within a week of the first ({s.cohort} people counted).</p>

      {d.flagged.length > 0 && <>
        <h2 className="sec">Hidden by thumbs down</h2>
        <ul className="adm-list" style={{ marginBottom: 10 }}>
          {d.flagged.map((l) => (
            <li key={l.id} className="adm-lesson">
              <Link className="adm-main" href={open(l.id)}><b>{l.title}</b><span>Out of the library until you decide</span></Link>
              <button className="btn adm-del" onClick={() => act({ action: 'restore', lesson: l.id }, 'Back in the library.')}>Restore</button>
              <button className="btn adm-del" onClick={() => del(l.id)}>Delete</button>
            </li>
          ))}
        </ul>
      </>}

      <h2 className="sec">What people told us</h2>
      <div className="seg adm-seg" role="radiogroup" aria-label="Show">
        <button role="radio" aria-checked={show === 'open'} className={show === 'open' ? 'sel' : ''} onClick={() => setShow('open')}>To read</button>
        <button role="radio" aria-checked={show === 'all'} className={show === 'all' ? 'sel' : ''} onClick={() => setShow('all')}>All</button>
      </div>
      {!items.length ? <p className="muted" style={{ margin: '6px' }}>Nothing new.</p> : (
        <ul className="adm-list" style={{ marginBottom: 10 }}>
          {items.map((i) => (
            <li key={i.id} className="adm-lesson" style={{ alignItems: 'flex-start', opacity: i.done ? 0.6 : 1 }}>
              <span style={{ flex: 'none', marginTop: 2, color: 'var(--dim)' }}><Icon name={i.kind === 'rating' ? 'thumbdown' : i.kind === 'report' ? 'flag' : 'help'} /></span>
              <div className="adm-main">
                <b>{KIND[i.kind] || i.kind}{i.title ? ` · ${i.title}` : ''}{i.step != null && i.step >= 0 ? ` · step ${i.step + 1}` : ''}</b>
                {i.reasons.length > 0 && <span>{i.reasons.join(', ')}</span>}
                {i.body && <span style={{ whiteSpace: 'normal', color: 'var(--ink)' }}>&ldquo;{i.body}&rdquo;</span>}
                <span>{ago(i.at)}{i.lesson && <> · <Link href={open(i.lesson, i.step)} style={{ color: 'inherit', textDecoration: 'underline' }}>open lesson</Link></>}</span>
              </div>
              {!i.done && <button className="btn adm-del" onClick={() => act({ action: 'done', id: i.id }, 'Marked as read.')}>Done</button>}
            </li>
          ))}
        </ul>
      )}

      <h2 className="sec">Weakest lessons</h2>
      {!d.lessons.length ? <p className="muted" style={{ margin: '6px' }}>No watching data yet.</p> : (
        <ul className="adm-list" style={{ marginBottom: 10 }}>
          {d.lessons.slice(0, 25).map((l) => (
            <li key={l.id} className="adm-lesson">
              <Link className="adm-main" href={open(l.id)}>
                <b>{l.title}{l.hidden ? ' (hidden)' : ''}</b>
                <span>{l.viewers} watched · {pct(l.completion)} finished{l.dropStep != null ? ` · most stop at step ${l.dropStep + 1}` : ''}</span>
                <span>{l.up} up · {l.down} down{l.reports ? ` · ${l.reports} reports` : ''}{l.fails ? ` · ${l.fails} failures` : ''} · {l.simpler} Simpler · {l.asks} questions · {l.replays} replays</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="sec">Steps people struggle with</h2>
      {!d.steps.length ? <p className="muted" style={{ margin: '6px' }}>Nothing stands out yet.</p> : (
        <ul className="adm-list">
          {d.steps.slice(0, 20).map((x) => (
            <li key={x.lesson + ':' + x.step} className="adm-lesson">
              <Link className="adm-main" href={open(x.lesson, x.step)}>
                <b>Step {x.step + 1} · {x.title}</b>
                <span>{x.drop} stopped here · {x.simpler} Simpler · {x.asks} questions · {x.replays} replays</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <GuestFails />
    </div>
  );
}
