'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Avatar as Photo } from '@/components/Avatar';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { GiftSheet } from '@/components/admin/GiftSheet';
import { useApp } from '@/lib/client/app';
import { friendlyPass } from '@/lib/passnames';
import { type Detail, ago, day, getJson, keepScroll, money, paidLine, plan, restoreScroll, useKept, when } from '@/lib/client/admin';

type Tab = 'lessons' | 'activity' | 'payments' | 'feedback';
const ACT: Record<string, string> = {
  landing: 'Saw the website', try: 'Tapped Try Creide', open: 'Opened Creide', start: 'Started a new lesson', done: 'Finished a lesson',
  signin: 'Signed in', complete: 'Watched to the end', fail: 'Hit an error', ask: 'Asked a question', simpler: 'Tapped Simpler',
};
const FB: Record<string, string> = { rating: 'Rating', report: 'Report', help: 'Help message', pass_lapse: 'After their pass ended', lesson_fail: 'After an error' };

/** One person: a summary on top, then their lessons, activity, payments and feedback in tabs. */
export default function AdminUser() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<Detail | null>(null);
  const [err, setErr] = useState('');
  const [tab, setTab] = useKept<Tab>('user_tab', 'lessons');
  const [gift, setGift] = useState(false);
  const { toast } = useApp();
  const load = () => getJson<Detail>(`/api/admin/users/${id}`).then((j) => { setD(j); restoreScroll(); }, (e) => setErr(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function revoke(ref: string) {
    const r = await fetch('/api/admin/gift?ref=' + encodeURIComponent(ref), { method: 'DELETE' }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : { error: "You're offline." };
    if (!r?.ok) { toast(j.error || 'Could not take it back.'); return; }
    toast('Taken back. The days came off their pass.');
    load();
  }
  const u = d?.user;
  return (
    <AdminShell title="Person">
      {err ? <p className="err adm-pad">{err}</p> : !d || !u ? <Loading /> : (
        <>
          <div className="adm-who big">
            <Photo className="adm-av" url={u.avatar_url} name={u.name || u.email || 'G'} />
            <div><h3>{u.name || u.email || (d.kind === 'guest' ? 'Guest' : 'No name')}</h3><span className="muted">{u.email || u.phone || 'No email'}</span></div>
          </div>
          <div className="adm-grid adm-sum">
            <div className="adm-card"><b>{d.lessons.length}</b><span>new lessons</span></div>
            <div className="adm-card"><b>{d.finished ?? '—'}</b><span>watched to the end</span></div>
            <div className="adm-card"><b>{money(d.totalUsd)}</b><span>AI cost so far</span></div>
            <div className="adm-card"><b>{d.activeDays ?? '—'}</b><span>days active</span></div>
          </div>
          <ul className="rules">
            <li><span>Who</span><span>{d.kindLabel || '—'}{d.convertedAt ? ` · ${day(d.convertedAt)}` : ''}</span></li>
            <li><span>Plan</span><span>{plan(u)}</span></li>
            <li><span>Paid</span><span>{paidLine(u)}</span></li>
            <li><span>Joined</span><span>{day(u.created_at)}</span></li>
            <li><span>Last seen</span><span>{ago(u.last_seen)}</span></li>
            <li><span>Questions asked</span><span>{d.questions}</span></li>
            <li><span>Errors hit</span><span>{d.fails ?? '—'}</span></li>
            <li><span>Onboarding</span><span>{d.onboarded ? 'Done' : d.onboarded === false ? 'Not yet' : 'Not recorded'}</span></li>
          </ul>
          {d.kind !== 'guest' && (
            <div className="row" style={{ marginTop: 12 }}>
              <button className="btn" onClick={() => setGift(true)}>Give a pass</button>
              <Link className="btn" href={`/admin/messages?to=${u.id}&name=${encodeURIComponent(u.name || u.email || '')}`}>Send a message</Link>
            </div>
          )}
          {gift && <GiftSheet to={u.id} name={u.name || u.email || ''} onClose={() => setGift(false)} onDone={load} />}
          <div className="seg adm-seg adm-tabs2" role="tablist">
            {(['lessons', 'activity', 'payments', 'feedback'] as Tab[]).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'sel' : ''} onClick={() => setTab(k)}>
                {k === 'lessons' ? `Lessons ${d.lessons.length}` : k === 'activity' ? 'Activity' : k === 'payments' ? `Payments ${d.payments.length}` : `Feedback ${d.feedback?.length ?? 0}`}
              </button>
            ))}
          </div>
          {tab === 'lessons' && (
            <ul className="adm-feed">
              {d.lessons.length ? d.lessons.map((l) => (
                <li key={l.id}><Link href={`/l/${l.id}`} onClick={keepScroll}>{l.title || l.query}</Link><span>{day(l.created_at)} · {l.status === 'complete' ? 'complete' : l.status} · {l.charge || 'free'} · {money(l.usd || 0)}</span></li>
              )) : <li><span className="muted">No lessons yet</span></li>}
            </ul>
          )}
          {tab === 'activity' && (
            <ul className="adm-feed">
              {d.activity?.length ? d.activity.map((a, i) => (
                <li key={i}><span>{ACT[a.kind] || a.kind}{a.lesson && a.lesson.length > 8 ? <> · <Link href={`/l/${a.lesson}`} onClick={keepScroll}>lesson</Link></> : ''}</span><span>{when(a.at)}</span></li>
              )) : <li><span className="muted">Nothing recorded yet</span></li>}
            </ul>
          )}
          {tab === 'payments' && (
            <ul className="adm-feed">
              {d.payments.length ? d.payments.map((p) => (
                p.provider === 'gift' ? (
                  <li key={p.reference} style={{ display: 'grid', gap: 4 }}>
                    <span style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                      <span>{friendlyPass(p.pass_name || `${p.pass_days}-day pass`)} · gift{p.status === 'revoked' ? ' · taken back' : ''}</span>
                      <span>GH₵ 0 · {day(p.created_at)}</span>
                    </span>
                    {p.note && <span className="muted" style={{ whiteSpace: 'normal' }}>{p.note}</span>}
                    {p.status === 'gift' && <button className="btn" style={{ justifySelf: 'start' }} onClick={() => revoke(p.reference)}>Take it back</button>}
                  </li>
                ) : (
                  <li key={p.reference}><span>{p.pass_days ? friendlyPass(p.pass_name || `${p.pass_days}-day pass`) : `${p.credits} lessons`} · {p.provider}</span><span>GH₵ {(p.amount_pesewas / 100).toFixed(0)} · {p.status} · {day(p.created_at)}</span></li>
                )
              )) : <li><span className="muted">No payments</span></li>}
            </ul>
          )}
          {tab === 'feedback' && (
            <ul className="adm-feed">
              {d.feedback?.length ? d.feedback.map((f, i) => (
                <li key={i} style={{ display: 'grid' }}>
                  <span><b>{FB[f.kind] || f.kind}</b>{f.up != null ? (f.up ? ' · thumbs up' : ' · thumbs down') : ''}{f.reasons?.length ? ` · ${f.reasons.join(', ')}` : ''} · <span className="muted">{when(f.created_at)}</span></span>
                  {f.body && <span style={{ whiteSpace: 'normal', color: 'var(--ink)' }}>{f.body}</span>}
                  {f.lesson_id && <Link href={`/l/${f.lesson_id}`} onClick={keepScroll}>Open the lesson</Link>}
                </li>
              )) : <li><span className="muted">No feedback</span></li>}
            </ul>
          )}
        </>
      )}
    </AdminShell>
  );
}
