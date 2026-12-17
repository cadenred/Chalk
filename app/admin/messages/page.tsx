'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { useApp } from '@/lib/client/app';
import { getJson, when } from '@/lib/client/admin';

interface Msg { id: number; title: string | null; body: string; to_user: string | null; toName: string | null; created_at: string; ends_at: string | null; art?: number | null; image?: string | null }
interface Img { id: number | null; url: string; builtin: boolean }


/** Drag to position and zoom to fit the popup's 4:3 picture frame; the crop becomes its own picture. */
function Cropper({ src, onDone, onCancel, busy }: { src: string; onDone: (b: Blob) => void; onCancel: () => void; busy: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null);
  const [fw, setFw] = useState(300);
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => { if (frame.current) setFw(frame.current.clientWidth); }, []);
  const fh = (fw * 3) / 4;
  const base = nat ? Math.max(fw / nat.w, fh / nat.h) : 1;
  const minZoom = nat ? Math.min(fw / nat.w, fh / nat.h) / base : 1; // below 1 the whole picture fits inside the frame
  const iw = nat ? nat.w * base * zoom : fw, ih = nat ? nat.h * base * zoom : fh;
  const clamp = (x: number, y: number, w = iw, h = ih) => ({ x: w <= fw ? 0 : Math.max(-(w - fw) / 2, Math.min((w - fw) / 2, x)), y: h <= fh ? 0 : Math.max(-(h - fh) / 2, Math.min((h - fh) / 2, y)) });
  const c = clamp(pos.x, pos.y);
  const left = fw / 2 - iw / 2 + c.x, top = fh / 2 - ih / 2 + c.y;
  function done() {
    const img = imgRef.current;
    if (!img || !nat) return;
    const W = 960, H = 720, k = W / fw;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = (frame.current && getComputedStyle(frame.current).backgroundColor) || '#141517'; // what's left over matches the popup
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, left * k, top * k, iw * k, ih * k);
    cv.toBlob((b) => { if (b) onDone(b); }, 'image/jpeg', 0.88);
  }
  return (
    <div className="crop">
      <p className="muted adm-pad" style={{ margin: '0 0 8px', fontSize: 13 }}>Drag to move, slide to zoom (all the way out shows the whole picture). This is exactly the frame users see.</p>
      <div ref={frame} className="news-ph crop-frame"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => { if (!drag.current) return; const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y; drag.current = { x: e.clientX, y: e.clientY }; setPos((p) => clamp(p.x + dx, p.y + dy)); }}
        onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={imgRef} src={src} alt="" crossOrigin="anonymous" draggable={false} onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={{ position: 'absolute', left, top, width: iw, height: ih, maxWidth: 'none', objectFit: 'fill', userSelect: 'none', touchAction: 'none' }} />
      </div>
      <input type="range" min={nat ? minZoom : 1} max={3} step={0.01} value={zoom} onChange={(e) => { const z = Number(e.target.value); setZoom(z); if (nat) { const w = nat.w * base * z, h = nat.h * base * z; setPos((p) => clamp(p.x, p.y, w, h)); } }} aria-label="Zoom" style={{ width: '100%', marginTop: 10 }} />
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn" disabled={!nat || busy} onClick={() => { setZoom(minZoom); setPos({ x: 0, y: 0 }); }}>Fit whole picture</button>
        <button type="button" className="btn" disabled={!nat || busy} onClick={() => { setZoom(1); setPos({ x: 0, y: 0 }); }}>Fill frame</button>
        <button type="button" className="btn pri" disabled={!nat || busy} onClick={done}>{busy ? 'Saving…' : 'Use this crop'}</button>
        <button type="button" className="btn" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/** The popup exactly as users see it. */
function Preview({ title, body, photo }: { title: string; body: string; photo: string | null }) {
  return (
    <div className="sheet-sim" aria-label="Preview of the popup">
      <div className="grab" />
      {photo && <figure className="news-ph"><img src={photo} alt="" /></figure>}
      <h3 className="hand">{title.trim() || 'From Creide'}</h3>
      <p className="news-body">{body.trim() || 'Your message shows here.'}</p>
      <div className="row"><span className="btn pri">Got it</span></div>
    </div>
  );
}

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
  const [pick, setPick] = useState<string | null>(null); // null = no picture
  const [crop, setCrop] = useState<{ src: string; file?: File } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [upErr, setUpErr] = useState(''); // stays on screen until the next try
  const [editId, setEditId] = useState<number | null>(null); // editing a message already sent
  const [again, setAgain] = useState(false);
  const [picker, setPicker] = useState(false); // the window with all pictures
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => { getJson<{ images: Img[] }>('/api/admin/news/photos').then((j) => setImgs(j.images), (e) => setImgErr(e.message)); }, []);
  function choose(f: File | undefined) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast('That picture is over 5 MB. Try a smaller one.'); return; }
    setPicker(false);
    upload(f); // saved and picked at once; "Crop to fit" is optional afterwards
  }
  async function upload(f: File | undefined) {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { toast('That picture is over 5 MB. Try a smaller one.'); return; }
    setUploading(true); setUpErr('');
    const fd = new FormData();
    fd.append('file', f);
    const r = await fetch('/api/admin/news/photos', { method: 'POST', body: fd }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setUploading(false);
    if (!r) { const m = 'Could not reach the server. Check your connection and try again.'; setUpErr(m); toast(m); return; }
    if (!r.ok) { const m = j.error || `Could not upload it (error ${r.status}).`; setUpErr(m); toast(m); return; }
    setImgs((l) => [...(l || []).filter((x) => x.builtin), j.image, ...(l || []).filter((x) => !x.builtin)]);
    setPick(j.image.url);
    setCrop(null);
    toast('Saved. It\u2019s picked for this message and kept for later.');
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
    if (editId == null && one && !to.trim()) { toast('Type their email.'); return; }
    setBusy(true);
    if (editId != null) {
      const r = await fetch('/api/admin/news', {
        method: 'PATCH', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: editId, title: title.trim(), body: body.trim(), ends: ends ? new Date(ends + 'T23:59:59').toISOString() : null, image: pick ?? '', again }),
      });
      const j = await r.json().catch(() => ({}));
      setBusy(false);
      if (!r.ok) { toast(j.error || 'Could not save.'); return; }
      cancelEdit();
      toast(again ? 'Saved. It pops up again for everyone.' : 'Saved. People who already saw it won\u2019t see it again.');
      load();
      return;
    }
    const r = await fetch('/api/admin/news', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: title.trim() || undefined, body: body.trim(), to: one ? to.trim() : undefined, ends: ends ? new Date(ends + 'T23:59:59').toISOString() : null, image: pick ?? '' }),
    });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast(j.error || 'Could not send.'); return; }
    setTitle(''); setBody(''); setEnds(''); setPick(null);
    toast(one ? 'Sent. It pops up on their next open.' : 'Sent. It pops up for everyone on their next open.');
    load();
  }
  function startEdit(m: Msg) {
    setEditId(m.id); setTitle(m.title || ''); setBody(m.body); setPick(m.image === '' ? null : m.image || `/news/${(m.id % 17) + 1}.webp`); setAgain(false); setCrop(null);
    setEnds(m.ends_at ? m.ends_at.slice(0, 10) : '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  function cancelEdit() { setEditId(null); setTitle(''); setBody(''); setEnds(''); setPick(null); setAgain(false); setCrop(null); }
  async function remove(m: Msg) {
    const before = list;
    setList((l) => (l || []).filter((x) => x.id !== m.id));
    toast('Taken down');
    const r = await fetch('/api/admin/news?id=' + m.id, { method: 'DELETE' }).catch(() => null);
    if (!r || !r.ok) { setList(before); toast('Could not take it down. Put back.'); }
  }
  const running = (m: Msg) => !m.ends_at || new Date(m.ends_at).getTime() > Date.now();
  return (
    <>
      <form className="msg-form" onSubmit={send}>
        {editId != null && <p className="adm-pad" style={{ margin: '0 0 4px' }}><b>Editing a sent message</b> <button type="button" className="btn" style={{ height: 30, marginLeft: 8 }} onClick={cancelEdit}>Cancel</button></p>}
        {editId == null && <div className="seg adm-seg" role="radiogroup" aria-label="Send to">
          <button type="button" role="radio" aria-checked={!one} className={!one ? 'sel' : ''} onClick={() => setOne(false)}>Everyone</button>
          <button type="button" role="radio" aria-checked={one} className={one ? 'sel' : ''} onClick={() => setOne(true)}>One person</button>
        </div>}
        {editId == null && one && (toName && to === sp.get('to')
          ? <p className="muted adm-pad">To {toName} <button type="button" className="btn" style={{ height: 30, marginLeft: 8 }} onClick={() => setTo('')}>Change</button></p>
          : <label className="field"><input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Their email" aria-label="Their email" inputMode="email" /></label>)}
        <label className="field"><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional)" aria-label="Title" maxLength={80} /></label>
        <label className="field"><textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="What's new, or what you want to say" aria-label="Message" maxLength={1200} /></label>
        <label className="field"><span className="muted" style={{ fontSize: 13 }}>Stop showing after (optional)</span><input type="date" value={ends} onChange={(e) => setEnds(e.target.value)} aria-label="End date" /></label>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {pick ? <>
            <span className="muted" style={{ fontSize: 13 }}>Picture chosen</span>
            <button type="button" className="btn" style={{ height: 34 }} onClick={() => { setSel(pick); setPicker(true); }}>Change</button>
            <button type="button" className="btn" style={{ height: 34 }} onClick={() => setCrop({ src: pick })}>Crop to fit</button>
            <button type="button" className="btn" style={{ height: 34 }} onClick={() => setPick(null)}>Remove</button>
          </> : <button type="button" className="btn" style={{ height: 34 }} onClick={() => { setSel(null); setPicker(true); }}>Add picture</button>}
        </div>
        {uploading && !crop && <p className="muted adm-pad" style={{ margin: 0 }}>Uploading the picture…</p>}
        {upErr && <p className="err adm-pad" style={{ margin: 0 }}>{upErr}</p>}
        {crop && <Cropper src={crop.src} busy={uploading}
          onCancel={() => setCrop(null)}
          onDone={(b) => upload(new File([b], 'crop.jpg', { type: 'image/jpeg' }))} />}
        <h2 className="adm-h" style={{ margin: '10px 0 0' }}>Preview</h2>
        <Preview title={title} body={body} photo={pick} />
        {editId != null && <label className="field" style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} style={{ width: 'auto' }} /><span className="muted" style={{ fontSize: 13 }}>Show again to everyone who already saw it</span></label>}
        <div className="row"><button className="btn pri" disabled={busy || !body.trim()}>{busy ? (editId != null ? 'Saving…' : 'Sending…') : editId != null ? 'Save changes' : 'Send'}</button></div>
      </form>
      <p className="muted adm-pad" style={{ fontSize: 13 }}>It pops up once, the next time they open Creide, never during a lesson. If several are waiting, only the newest pops up; the rest are in Help under What&rsquo;s new. <Link href="/?pv=news" style={{ color: 'var(--ink)' }}>Preview the newest</Link></p>
      {picker && (
        <>
          <div className="scrim" onClick={() => setPicker(false)} />
          <div className="sheet adm-sheet" role="dialog" aria-label="Choose a picture" style={{ display: 'flex', flexDirection: 'column', maxHeight: '86dvh' }}>
            <div className="grab" />
            <h3 className="hand">Choose a picture</h3>
            <p className="muted" style={{ margin: '0 0 8px', fontSize: 13 }}>Tap one, then Confirm. Uploads are kept here for later. JPEG, PNG or WebP, up to 5 MB.</p>
            <label className="btn" style={{ margin: '0 0 10px', cursor: 'pointer', alignSelf: 'flex-start' }}>
              {uploading ? 'Uploading…' : 'Upload a picture'}
              <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={uploading} onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
            <div style={{ overflow: 'auto', flex: 1, minHeight: 0 }}>
              {imgErr ? <p className="err">{imgErr}</p> : !imgs ? <Loading /> : (
                <ul className="np-grid">
                  {imgs.map((im) => (
                    <li key={im.url} className={sel === im.url ? 'sel' : ''}>
                      <button type="button" className="pick" onClick={() => setSel(sel === im.url ? null : im.url)} aria-pressed={sel === im.url} aria-label="Select this picture">
                        <div className="ph"><img src={im.url} alt="" loading="lazy" /></div>
                      </button>
                      {!im.builtin && <div className="cap"><button type="button" className="btn adm-del" style={{ height: 30 }} onClick={() => { removeImg(im); if (sel === im.url) setSel(null); }}>Delete</button></div>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <button type="button" className="btn pri" disabled={!sel} onClick={() => { setPick(sel); setPicker(false); if (sel) setCrop({ src: sel }); }}>Confirm</button>
              <button type="button" className="btn" onClick={() => setPicker(false)}>Cancel</button>
            </div>
          </div>
        </>
      )}
      <h2 className="adm-h">Sent</h2>
      {err ? <p className="err adm-pad">{err}</p> : !list ? <Loading /> : (
        <ul className="adm-list">
          {list.length ? list.map((m) => (
            <li key={m.id} className="adm-lesson">
              <span className="adm-main">
                <b>{m.title || 'From Creide'}</b>
                <span>{m.body}</span>
                <span>{m.to_user ? `To ${m.toName}` : 'To everyone'} · {when(m.created_at)}{m.ends_at ? ` · ${running(m) ? 'until' : 'ended'} ${when(m.ends_at)}` : ''}</span>
              </span>
              <div className="adm-acts"><button className="btn" onClick={() => startEdit(m)}>Edit</button><button className="btn adm-del" onClick={() => remove(m)}>Take down</button></div>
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
