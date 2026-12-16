'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { useApp } from '@/lib/client/app';
import { type L, day, keepScroll, restoreScroll, useKept } from '@/lib/client/admin';

/** The real state of a lesson: complete, failed, still being written, or abandoned part-way. */
function stateLine(l: L) {
  const total = l.step_count ?? 0;
  if (l.state === 'complete' || l.status === 'complete') return `Complete · ${total} steps`;
  if (l.status === 'failed') return `Failed · ${l.written ?? 0} steps written · not in library`;
  if (l.state === 'writing') return `Writing now · ${l.written ?? 0}${total ? ` of ${total}` : ''} steps`;
  return `Unfinished · ${l.written ?? 0}${total ? ` of ${total}` : ''} steps · not in library`;
}

export default function AdminLibrary() {
  const { toast } = useApp();
  const [q, setQ] = useKept('library_q', '');
  const [list, setList] = useState<L[] | null>(null);
  const [err, setErr] = useState('');
  const [del, setDel] = useState<L | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback((text: string) => {
    fetch('/api/admin/library?q=' + encodeURIComponent(text), { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) setErr(j.error || 'Could not load.'); else { setErr(''); setList(j.lessons); restoreScroll(); } }).catch(() => setErr('Could not load.'));
  }, []);
  useEffect(() => { const t = setTimeout(() => load(q), 250); return () => clearTimeout(t); }, [q, load]);
  // Optimistic: the row changes the moment you tap; it goes back if the server refuses.
  async function toggleHidden(l: L) {
    const hidden = !l.hidden;
    const patch = (h: boolean, why: string | null) => setList((cur) => (cur || []).map((x) => (x.id === l.id ? { ...x, hidden: h, hidden_reason: why } : x)));
    patch(hidden, hidden ? 'admin' : null);
    toast(hidden ? 'Hidden from the library' : 'Back in the library');
    const r = await fetch(`/api/admin/library/${l.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hidden }) }).catch(() => null);
    if (!r || !r.ok) { patch(!!l.hidden, l.hidden_reason ?? null); const j = r ? await r.json().catch(() => ({})) : {}; toast(j.error || 'Could not change it. Put back.'); }
  }
  async function remove() {
    if (!del) return;
    const gone = del, before = list;
    setList((l) => (l || []).filter((x) => x.id !== gone.id));
    setDel(null);
    toast('Lesson deleted');
    const r = await fetch(`/api/admin/library/${gone.id}`, { method: 'DELETE' }).catch(() => null);
    if (!r || !r.ok) { setList(before); const j = r ? await r.json().catch(() => ({})) : {}; toast(j.error || 'Could not delete. Put back.'); }
  }
  return (
    <AdminShell>
      <label className="field adm-search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons" aria-label="Search lessons" /></label>
      {err ? <p className="err adm-pad">{err}</p> : !list ? <Loading /> : (
        <ul className="adm-list">
          {list.map((l) => (
            <li key={l.id} className="adm-lesson">
              <Link href={`/l/${l.id}`} className="adm-main" onClick={keepScroll}>
                <b>{l.title || l.query}</b>
                <span>{l.by || 'Unknown'} · {day(l.created_at)}{l.charge ? ` · paid with ${l.charge}` : ''}</span>
                <span>{stateLine(l)} · {l.plays ?? 0} plays{l.ai ? ` · ${l.ai}` : ''}</span>
                {l.hidden && <span className="adm-paid">Not in library · {l.hidden_reason === 'sensitive' ? 'sensitive topic' : l.hidden_reason === 'personal' ? 'someone\u2019s own copy' : l.hidden_reason === 'feedback' ? 'hidden by thumbs down' : 'hidden by you'}</span>}
                {l.error && l.state !== 'complete' && <span title={l.error}>Why: {l.error}</span>}
              </Link>
              <div className="adm-acts">
                {l.status !== 'complete' && <Link className="btn adm-del" href={`/l/${l.id}?finish=1&step=${l.written ?? 0}`} onClick={keepScroll}>Finish</Link>}
                <button className="btn adm-del" onClick={() => toggleHidden(l)}>{l.hidden ? 'Show' : 'Hide'}</button>
                <button className="btn adm-del" onClick={() => setDel(l)}>Delete</button>
              </div>
            </li>
          ))}
          {!list.length && <li className="muted adm-pad">No lessons found.</li>}
        </ul>
      )}
      {del && (
        <>
          <div className="scrim" onClick={() => !busy && setDel(null)} />
          <div className="sheet" role="dialog" aria-label="Delete lesson">
            <div className="grab" />
            <h3>Delete &ldquo;{del.title || del.query}&rdquo;?</h3>
            <p className="muted">It goes from the library for everyone, with its audio. This can&rsquo;t be undone.</p>
            <div className="row">
              <button className="btn" onClick={() => setDel(null)} disabled={busy}>Cancel</button>
              <button className="btn pri" onClick={remove} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</button>
            </div>
          </div>
        </>
      )}
    </AdminShell>
  );
}

