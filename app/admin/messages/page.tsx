'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { useApp } from '@/lib/client/app';
import { getJson, when } from '@/lib/client/admin';

interface Msg { id: number; title: string | null; body: string; to_user: string | null; toName: string | null; created_at: string; ends_at: string | null; art?: number | null }
interface Ph { slot: number; query: string; url: string | null; credit: string | null; source_url: string | null }

function Messages() {
  const { toast } = useApp();
  const sp = useSearchParams();
  const [list, setList] = useState<Msg[] | null>(null);
  const [err, setErr] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [to, setTo] = useState(sp.get('to') || '');
  const [toName] = useState(sp.get('name') || '');
  const [one, setOne] = useState(!!sp.get('to'));
  const [ends, setEnds] = useState('');
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<Ph[] | null>(null);
  const [phErr, setPhErr] = useState('');
  const [art, setArt] = useState<number | null>(null); // null = take turns
  const [swap, setSwap] = useState<Record<number, string>>({});
  const [swapping, setSwapping] = useState<number | null>(null);
  useEffect(() => { getJson<{ photos: Ph[] }>('/api/admin/news/photos').then((j) => setPhotos(j.photos), (e) => setPhErr(e.message)); }, []);
  async function swapOne(slot: number) {
    const query = (swap[slot] || '').trim();
    if (query.length < 2) return;
    setSwapping(slot);
    const r = await fetch('/api/admin/news/photos', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ slot, query }) });
    const j = await r.json().catch(() => ({}));
    setSwapping(null);
    if (!r.ok) { toast(j.error || 'Could not find one.'); return; }
    setPhotos((l) => (l || []).map((p) => (p.slot === slot ? j.photo : p)));
    setSwap((m) => ({ ...m, [slot]: '' }));
  }
  const load = useCallback(() => { getJson<{ news: Msg[] }>('/api/admin/news').then((j) => setList(j.news), (e) => setErr(e.message)); }, []);
  useEffect(load, [load]);
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim() || busy) return;
    if (one && !to.trim()) { toast('Type their email.'); return; }
    setBusy(true);
    const r = await fetch('/api/admin/news', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: title.trim() || undefined, body: body.trim(), to: one ? to.trim() : undefined, ends: ends ? new Date(ends + 'T23:59:59').toISOString() : null, art }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast(j.error || 'Could not send.'); return; }
    setTitle(''); setBody(''); setEnds(''); setArt(null);
    toast(one ? 'Sent. It pops up on their next open.' : 'Sent. It pops up for everyone on their next open.');
    load();
  }
  async function remove(m: Msg) {
    const r = await fetch('/api/admin/news?id=' + m.id, { method: 'DELETE' });
    if (!r.ok) { toast('Could not take it down.'); return; }
    setList((l) => (l || []).filter((x) => x.id !== m.id));
    toast('Taken down');
  }
  const running = (m: Msg) => !m.ends_at || new Date(m.ends_at).getTime() > Date.now();
  return (
    <>
      <form className="msg-form" onSubmit={send}>
        <div className="seg adm-seg" role="radiogroup" aria-label="Send to">
          <button type="button" role="radio" aria-checked={!one} className={!one ? 'sel' : ''} onClick={() => setOne(false)}>Everyone</button>
          <button type="button" role="radio" aria-checked={one} className={one ? 'sel' : ''} onClick={() => setOne(true)}>One person</button>
        </div>
        {one && (toName && to === sp.get('to')
          ? <p className="muted adm-pad">To {toName} <button type="button" className="btn" style={{ height: 30, marginLeft: 8 }} onClick={() => setTo('')}>Change</button></p>
          : <label className="field"><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Their email" aria-label="Their email" inputMode="email" /></label>)}
        <label className="field"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" aria-label="Title" maxLength={80} /></label>
        <label className="field"><textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What's new, or what you want to say" aria-label="Message" maxLength={1200} /></label>
        <label className="field"><span className="muted" style={{ fontSize: 13 }}>Stop showing after (optional)</span><input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} aria-label="End date" /></label>
        <p className="muted adm-pad" style={{ margin: '4px 6px 0', fontSize: 13 }}>Picture: {art == null ? 'the next one in turn' : `photo ${art + 1}`}{art != null && <button type="button" className="btn" style={{ height: 30, marginLeft: 8 }} onClick={() => setArt(null)}>Take turns</button>}</p>
        <div className="row"><button className="btn pri" disabled={busy || !body.trim()}>{busy ? 'Sending…' : 'Send'}</button></div>
      </form>
      <h2 className="adm-h">Message photos</h2>
      <p className="muted adm-pad" style={{ marginTop: 0, fontSize: 13 }}>Messages take these in turn. Tap one to use it for the next message. To swap one, type other words under it and press Enter. Photos come from Wikimedia Commons and Openverse, with their credit shown.</p>
      {phErr ? <p className="err adm-pad">{phErr}</p> : !photos ? <Loading /> : (
        <ul className="np-grid">
          {photos.map((p) => (
            <li key={p.slot} className={art === p.slot ? 'sel' : ''}>
              <button type="button" className="pick" onClick={() => setArt(art === p.slot ? null : p.slot)} aria-pressed={art === p.slot} aria-label={`Use photo ${p.slot + 1}`}>
                <div className="ph">{p.url ? <img src={p.url} alt={p.query} loading="lazy" referrerPolicy="no-referrer" /> : swapping === p.slot ? 'Looking…' : 'No photo yet'}</div>
              </button>
              <div className="cap">
                <span>{p.slot + 1}. {p.query}{p.credit ? ` · ${p.credit}` : ''}</span>
                <input value={swap[p.slot] || ''} onChange={(e) => setSwap((m) => ({ ...m, [p.slot]: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); swapOne(p.slot); } }} placeholder={swapping === p.slot ? 'Looking…' : 'Swap: type other words'} aria-label={`Swap photo ${p.slot + 1}`} disabled={swapping === p.slot} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="muted adm-pad" style={{ fontSize: 13 }}>It pops up once, the next time they open Chalk, never during a lesson. If several are waiting, only the newest pops up; the rest are in Help under What&rsquo;s new. <Link href="/?pv=news" style={{ color: 'var(--ink)' }}>Preview the newest</Link></p>
      <h2 className="adm-h">Sent</h2>
      {err ? <p className="err adm-pad">{err}</p> : !list ? <Loading /> : (
        <ul className="adm-list">
          {list.length ? list.map((m) => (
            <li key={m.id} className="adm-lesson">
              <span className="adm-main">
                <b>{m.title || 'From Chalk'}</b>
                <span>{m.body}</span>
                <span>{m.to_user ? `To ${m.toName}` : 'To everyone'} · {when(m.created_at)}{m.ends_at ? ` · ${running(m) ? 'until' : 'ended'} ${when(m.ends_at)}` : ''}</span>
              </span>
              <div className="adm-acts"><button className="btn adm-del" onClick={() => remove(m)}>Take down</button></div>
            </li>
          )) : <li className="muted adm-pad">Nothing sent yet.</li>}
        </ul>
      )}
    </>
  );
}

export default function AdminMessages() {
  return <AdminShell><Suspense fallback={<Loading />}><Messages /></Suspense></AdminShell>;
}
