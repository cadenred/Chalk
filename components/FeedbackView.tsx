'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { Loading } from '@/components/admin/AdminShell';
import { PopupPreview } from '@/components/News';
import { GuestFails } from '@/components/GuestFails';
import { useApp } from '@/lib/client/app';

interface LessonRow { id: string; title: string; hidden: boolean; steps: number | null; viewers: number; completion: number; dropStep: number | null; dropCount: number; simpler: number; asks: number; replays: number; seeks: number; up: number; down: number; reports: number; fails: number }
interface StepRow { lesson: string; title: string; step: number; drop: number; simpler: number; asks: number; replays: number }
interface Person { name: string | null; email: string | null; avatar: string | null; since: string | null }
interface Item { id: number; userId?: string | null; person?: Person | null; device?: string; reply?: string | null; repliedAt?: string | null; kind: string; lesson: string | null; title: string | null; step: number | null; up: boolean | null; reasons: string[]; body: string | null; done: boolean; at: string }
interface Data {
  days: number;
  summary: { viewers: number; completion: number; up: number; down: number; retention: number | null; cohort: number; buyers: number; repeat: number };
  lessons: LessonRow[]; steps: StepRow[]; flagged: { id: string; title: string }[]; items: Item[];
}

const pct = (x: number | null) => (x == null ? '–' : `${Math.round(x * 100)}%`);
const KIND: Record<string, string> = { rating: 'Thumbs down', report: 'Problem report', help: 'Message from Help', pass_lapse: 'Pass ended', lesson_fail: 'Lesson failed' };
const ago = (iso: string) => { const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000); return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };
const whoName = (i: Item) => (i.person?.name || i.person?.email?.split('@')[0] || (i.userId ? 'Signed-in person' : 'Guest'));
function Sender({ i }: { i: Item }) {
  const name = whoName(i), p = i.person;
  const sub = p?.email || (i.userId ? 'No email on file' : `no account${i.device ? ' · device ' + i.device : ''}`);
  const inner = (
    <>
      {p?.avatar ? <img className="adm-av" src={p.avatar} alt="" referrerPolicy="no-referrer" /> : <span className="adm-av">{name.slice(0, 1).toUpperCase()}</span>}
      <span className="adm-main"><b>{name}</b><span>{sub}</span></span>
    </>
  );
  return i.userId ? <Link className="fb-who" href={`/admin/users/${encodeURIComponent(i.userId)}`} onClick={(e) => e.stopPropagation()}>{inner}</Link> : <div className="fb-who">{inner}</div>;
}
const open = (id: string, step?: number | null) => `/l/${encodeURIComponent(id)}${step != null && step >= 0 ? `?step=${step}` : ''}`;

/** Owner only: what people actually do in lessons, and everything they told us. Worst first. */
export function FeedbackView() {
  const { me, toast } = useApp();
  const [d, setD] = useState<Data | null>(null);
  // opening this screen means the owner has seen what came in: the gold dot goes away
  useEffect(() => { fetch('/api/admin/feedback/new', { method: 'POST' }).catch(() => {}); window.dispatchEvent(new Event('chalk-admin-fb-seen')); }, []);
  const [err, setErr] = useState('');
  const [show, setShow] = useState<'open' | 'all'>('open');
  const [sel, setSel] = useState<Item | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    fetch('/api/admin/feedback', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) setErr(j.error || 'Could not load.'); else setD(j); })
      .catch(() => setErr('Could not load.'));
  }, []);
  useEffect(() => { if (me?.unlimited) load(); }, [me, load]);
  // Optimistic: "done" and replies show at once on the list; if the server says no, the list is put back.
  const patchItem = (id: number, f: (i: Item) => Item) => setD((cur) => (cur ? { ...cur, items: cur.items.map((i) => (i.id === id ? f(i) : i)) } : cur));
  const act = async (body: object, ok: string) => {
    const b = body as { action?: string; id?: number };
    const before = d;
    if (b.action === 'done' && typeof b.id === 'number') patchItem(b.id, (i) => ({ ...i, done: true }));
    toast(ok);
    const r = await fetch('/api/admin/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setD(before); toast(j.error || 'That didn’t work. Put back.'); return; }
    load();
  };
  const sendReply = async () => {
    if (!sel || !text.trim() || busy) return;
    const item = sel, reply = text, before = d;
    patchItem(item.id, (i) => ({ ...i, reply, repliedAt: new Date().toISOString(), done: true }));
    setSel(null); setText('');
    toast('Sent. They see it next time they open Creide.');
    const r = await fetch('/api/admin/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reply', id: item.id, text: reply }) }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    if (!r || !r.ok) { setD(before); setSel(item); setText(reply); toast(j.error || 'The reply didn’t send. Put back.'); return; }
    load();
  };
  const mailto = (i: Item) => {
    const q = i.body ? `\n\n> ${i.body.replace(/\n/g, '\n> ')}` : '';
    return `mailto:${encodeURIComponent(i.person?.email || '')}?subject=${encodeURIComponent('About your message to Creide')}&body=${encodeURIComponent(text.trim() + q)}`;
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
  if (!d) return <Loading words="Reading what people said" />;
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
            <li key={i.id} className="adm-lesson fb-item" style={{ alignItems: 'flex-start', opacity: i.done ? 0.6 : 1 }} onClick={() => { setSel(i); setText(''); }}>
              <span style={{ flex: 'none', marginTop: 2, color: 'var(--dim)' }}><Icon name={i.kind === 'rating' ? 'thumbdown' : i.kind === 'report' ? 'flag' : 'help'} /></span>
              <div className="adm-main">
                <Sender i={i} />
                <b>{KIND[i.kind] || i.kind}{i.title ? ` · ${i.title}` : ''}{i.step != null && i.step >= 0 ? ` · step ${i.step + 1}` : ''}</b>
                {i.reasons.length > 0 && <span>{i.reasons.join(', ')}</span>}
                {i.body && <span style={{ whiteSpace: 'normal', color: 'var(--ink)' }}>&ldquo;{i.body}&rdquo;</span>}
                <span>{ago(i.at)}{i.repliedAt ? ' · replied' : ''}{i.lesson && <> · <Link href={open(i.lesson, i.step)} onClick={(e) => e.stopPropagation()} style={{ color: 'inherit', textDecoration: 'underline' }}>open lesson</Link></>}</span>
              </div>
              {!i.done && <button className="btn adm-del" onClick={(e) => { e.stopPropagation(); act({ action: 'done', id: i.id }, 'Marked as read.'); }}>Done</button>}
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
      {sel && (
        <>
          <div className="scrim" onClick={() => setSel(null)} />
          <div className="sheet adm-sheet" role="dialog" aria-label="Message">
            <div className="grab" />
            <h3 className="hand">{KIND[sel.kind] || sel.kind}</h3>
            <Sender i={sel} />
            <dl className="fb-rows">
              <dt>When</dt><dd>{new Date(sel.at).toLocaleString()}</dd>
              {sel.lesson && <><dt>Lesson</dt><dd><Link href={open(sel.lesson, sel.step)}>{sel.title || sel.lesson}{sel.step != null && sel.step >= 0 ? ` · step ${sel.step + 1}` : ''}</Link></dd></>}
              {sel.reasons.length > 0 && <><dt>Reasons</dt><dd>{sel.reasons.join(', ')}</dd></>}
              {sel.person?.since && <><dt>Joined</dt><dd>{new Date(sel.person.since).toLocaleDateString()}</dd></>}
            </dl>
            {sel.body && <><div className="fb-k">What they wrote</div><p className="fb-body">{sel.body}</p></>}
            {sel.reply && <><div className="fb-k">Your reply{sel.repliedAt ? `, ${ago(sel.repliedAt)}` : ''}</div><p className="fb-body">{sel.reply}</p></>}
            {sel.userId ? (
              <>
                <div className="fb-k">{sel.reply ? 'Send another reply' : 'Your reply'} (in the app on their next visit{sel.person?.email ? ', and by email if you tap below' : ''})</div>
                <label className="field"><textarea className="fb-ta" value={text} onChange={(e) => setText(e.target.value)} maxLength={1200} placeholder="Write to them" aria-label="Reply" /></label>
                <div className="fb-k">Preview: what they will see</div>
                <PopupPreview title="About your message" body={text} quote={sel.body ? sel.body.slice(0, 160) : null} />
                <div className="row">
                  {!sel.done && <button className="btn" onClick={() => { act({ action: 'done', id: sel.id }, 'Marked as read.'); setSel(null); }}>Mark done</button>}
                  <button className="btn pri" disabled={busy || !text.trim()} onClick={sendReply}>{busy ? 'Sending…' : 'Send in app'}</button>
                </div>
                {sel.person?.email && <a className="btn" style={{ marginTop: 8, textAlign: 'center' }} href={mailto(sel)}>Also reply by email</a>}
              </>
            ) : <p className="muted adm-pad">This person has no account, so there is no way to reply to them.</p>}
          </div>
        </>
      )}
    </div>
  );
}
