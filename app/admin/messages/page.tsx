'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { useApp } from '@/lib/client/app';
import { getJson, when } from '@/lib/client/admin';

interface Msg { id: number; title: string | null; body: string; to_user: string | null; toName: string | null; created_at: string; ends_at: string | null; art?: number | null }
interface Img { id: number | null; url: string; builtin: boolean }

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
  const [imgs, setImgs] = useState<Img[] | null>(null);
  const [imgErr, setImgErr] = useState('');
  const [pick, setPick] = useState<string | null>(null); // null = take turns through the built-in set
  const [uploading, setUploading] = useState(false);
  useEffect(() => { getJson<{ images: Img[] }>('/api/admin/news/photos').then((j) => setImgs(j.images), (e) => setImgErr(e.message)); }, []);
  async function upload(f: File | undefined) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast('That picture is over 5 MB. Try a smaller one.'); return; }
    setUploading(true);
    const fd = new FormData();
    fd.append('file', f);
    const r = await fetch('/api/admin/news/photos', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    setUploading(false);
    if (!r.ok) { toast(j.error || 'Could not upload it.'); return; }
    setImgs((l) => [...(l || []).filter((x) => x.builtin), j.image, ...(l || []).filter((x) => !x.builtin)]);
    setPick(j.image.url);
    toast('Uploaded. It\u2019s picked for this message and kept for later.');
  }
  async function removeImg(im: Img) {
    if (im.id == null) return;
    const r = await fetch('/api/admin/news/photos?id=' + im.id, { method: 'DELETE' });
    if (!r.ok) { toast('Could not delete it.'); return; }
    setImgs((l) => (l || []).filter((x) => x.id !== im.id));
    if (pick === im.url) setPick(null);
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
      body: JSON.stringify({ title: title.trim() || undefined, body: body.trim(), to: one ? to.trim() : undefined, ends: ends ? new Date(ends + 'T23:59:59').toISOString() : null, image: pick }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast(j.error || 'Could not send.'); return; }
    setTitle(''); setBody(''); setEnds(''); setPick(null);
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
        <p className="muted adm-pad" style={{ margin: '4px 6px 0', fontSize: 13 }}>Picture: {pick ? 'the one you picked below' : 'the next of your pictures in turn'}{pick && <button type="button" className="btn" style={{ height: 30, marginLeft: 8 }} onClick={() => setPick(null)}>Take turns</button>}</p>
        <div className="row"><button className="btn pri" disabled={busy || !body.trim()}>{busy ? 'Sending…' : 'Send'}</button></div>
      </form>
      <h2 className="adm-h">Pictures</h2>
      <p className="muted adm-pad" style={{ marginTop: 0, fontSize: 13 }}>Tap one to use it for this message. Uploads are kept here for later. JPEG, PNG or WebP, up to 5 MB.</p>
      <label className="btn" style={{ margin: '0 0 10px', cursor: 'pointer' }}>
        {uploading ? 'Uploading…' : 'Upload a picture'}
        <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      </label>
      {imgErr ? <p className="err adm-pad">{imgErr}</p> : !imgs ? <Loading /> : (
        <ul className="np-grid">
          {imgs.map((im) => (
            <li key={im.url} className={pick === im.url ? 'sel' : ''}>
              <button type="button" className="pick" onClick={() => setPick(pick === im.url ? null : im.url)} aria-pressed={pick === im.url} aria-label="Use this picture">
                <div className="ph"><img src={im.url} alt="" loading="lazy" /></div>
              </button>
              {!im.builtin && <div className="cap"><button type="button" className="btn adm-del" style={{ height: 30 }} onClick={() => removeImg(im)}>Delete</button></div>}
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
