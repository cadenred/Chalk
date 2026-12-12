'use client';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from '@/components/Menu';
import { CostsView } from '@/components/CostsView';
import { useApp } from '@/lib/client/app';

interface U {
  id: string; name: string | null; email: string | null; phone: string | null; avatar_url: string | null;
  created_at: string; last_seen: string | null; free_lessons: number; credits: number; pass_until: string | null; pass_name: string | null; lessons: number;
}
interface L { id: string; title: string | null; query: string; status: string; plays?: number; step_count: number | null; created_at: string; by?: string | null; charge?: string | null; usd?: number }
interface Pay { reference: string; amount_pesewas: number; credits: number; pass_days: number; pass_name: string | null; provider: string; status: string; created_at: string }
interface Detail { user: U; lessons: L[]; questions: number; payments: Pay[]; totalUsd: number; onboarded?: boolean | null }

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const ago = (s: string | null) => {
  if (!s) return 'never';
  const m = (Date.now() - new Date(s).getTime()) / 60000;
  if (m < 2) return 'just now';
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
const money = (x: number) => (x > 0 && x < 0.001 ? '<$0.001' : `$${x.toFixed(x < 1 ? 3 : 2)}`);
function plan(u: U) {
  if (u.pass_until && new Date(u.pass_until).getTime() > Date.now()) {
    const d = Math.ceil((new Date(u.pass_until).getTime() - Date.now()) / 864e5);
    return `${u.pass_name || 'Pass'} · ${d} day${d > 1 ? 's' : ''} left`;
  }
  const parts = [];
  if (u.credits) parts.push(`${u.credits} lessons`);
  if (u.free_lessons) parts.push(`${u.free_lessons} free`);
  return parts.join(' · ') || 'Nothing left';
}

function Avatar({ u }: { u: U }) {
  const letter = (u.name || u.email || '?').trim()[0]?.toUpperCase() || '?';
  // eslint-disable-next-line @next/next/no-img-element
  return u.avatar_url ? <img className="adm-av" src={u.avatar_url} alt="" referrerPolicy="no-referrer" /> : <span className="adm-av">{letter}</span>;
}

function Users() {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'new' | 'active' | 'lessons'>('new');
  const [list, setList] = useState<U[] | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<Detail | null>(null);
  useEffect(() => {
    fetch('/api/admin/users', { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) setErr(j.error || 'Could not load users.'); else setList(j.users); }).catch(() => setErr('Could not load users.'));
  }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = (list || []).filter((u) => !t || `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(t));
    const k = (u: U) => (sort === 'lessons' ? u.lessons : new Date((sort === 'active' ? u.last_seen : u.created_at) || 0).getTime());
    return l.sort((a, b) => k(b) - k(a));
  }, [list, q, sort]);
  const [resetMsg, setResetMsg] = useState('');
  async function resetOnboarding(id: string) {
    setResetMsg('Resetting…');
    const r = await fetch(`/api/admin/users/${id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'reset_onboarding' }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setResetMsg(j.error || 'Could not reset.'); return; }
    setResetMsg('Done. Onboarding shows on their next visit to Home.');
    setOpen((o) => (o ? { ...o, onboarded: false } : o));
  }
  async function show(id: string) {
    setResetMsg('');
    const r = await fetch(`/api/admin/users/${id}`, { cache: 'no-store' });
    if (r.ok) setOpen(await r.json());
  }
  if (err) return <p className="err adm-pad">{err}</p>;
  if (!list) return <p className="muted adm-pad">Loading <span className="dots"><i /><i /><i /></span></p>;
  return (
    <>
      <label className="field adm-search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" aria-label="Search users" /></label>
      <div className="seg adm-seg" role="radiogroup" aria-label="Sort">
        {(['new', 'active', 'lessons'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={sort === k} className={sort === k ? 'sel' : ''} onClick={() => setSort(k)}>{k === 'new' ? 'Newest' : k === 'active' ? 'Last active' : 'Most lessons'}</button>
        ))}
      </div>
      <p className="muted adm-pad">{shown.length} user{shown.length === 1 ? '' : 's'}</p>
      <ul className="adm-list">
        {shown.map((u) => (
          <li key={u.id}>
            <button className="adm-user" onClick={() => show(u.id)}>
              <Avatar u={u} />
              <span className="adm-main"><b>{u.name || u.email || u.phone || 'No name'}</b><span>{u.email || u.phone || ''}</span><span>{plan(u)}</span></span>
              <span className="adm-side"><b>{u.lessons}</b><span>lessons</span><span>{ago(u.last_seen)}</span></span>
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <>
          <div className="scrim" onClick={() => setOpen(null)} />
          <div className="sheet adm-sheet" role="dialog" aria-label="User">
            <div className="grab" />
            <div className="adm-who"><Avatar u={open.user} /><div><h3>{open.user.name || 'No name'}</h3><span className="muted">{open.user.email || open.user.phone}</span></div></div>
            <ul className="rules">
              <li><span>Plan</span><span>{plan(open.user)}</span></li>
              <li><span>Signed up</span><span>{day(open.user.created_at)}</span></li>
              <li><span>Last active</span><span>{ago(open.user.last_seen)}</span></li>
              <li><span>New lessons</span><span>{open.lessons.length}</span></li>
              <li><span>Questions asked</span><span>{open.questions}</span></li>
              <li><span>AI cost so far</span><span>{money(open.totalUsd)}</span></li>
              <li><span>Onboarding</span><span>{open.onboarded === false ? 'Shows next visit' : open.onboarded ? 'Done' : 'Not recorded'}</span></li>
            </ul>
            <div className="row"><button className="btn" onClick={() => resetOnboarding(open.user.id)}>Show onboarding again</button></div>
            {resetMsg && <p className="muted" aria-live="polite" style={{ margin: '10px 4px 0' }}>{resetMsg}</p>}
            <h2 className="sec">Lessons</h2>
            <ul className="rules">
              {open.lessons.length ? open.lessons.map((l) => (
                <li key={l.id}><Link href={`/l/${l.id}`}>{l.title || l.query}</Link><span>{day(l.created_at)} · {l.charge || 'free'} · {money(l.usd || 0)}</span></li>
              )) : <li><span className="muted">None yet</span></li>}
            </ul>
            <h2 className="sec">Payments</h2>
            <ul className="rules">
              {open.payments.length ? open.payments.map((p) => (
                <li key={p.reference}><span>{p.pass_days ? p.pass_name || `${p.pass_days}-day pass` : `${p.credits} lessons`} · {p.provider}</span><span>GH₵ {(p.amount_pesewas / 100).toFixed(0)} · {p.status} · {day(p.created_at)}</span></li>
              )) : <li><span className="muted">No payments</span></li>}
            </ul>
            <div className="row"><button className="btn" onClick={() => setOpen(null)}>Close</button></div>
          </div>
        </>
      )}
    </>
  );
}

function Library() {
  const { toast } = useApp();
  const [q, setQ] = useState('');
  const [list, setList] = useState<L[] | null>(null);
  const [err, setErr] = useState('');
  const [del, setDel] = useState<L | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback((text: string) => {
    fetch('/api/admin/library?q=' + encodeURIComponent(text), { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) setErr(j.error || 'Could not load.'); else { setErr(''); setList(j.lessons); } }).catch(() => setErr('Could not load.'));
  }, []);
  useEffect(() => { const t = setTimeout(() => load(q), 250); return () => clearTimeout(t); }, [q, load]);
  async function remove() {
    if (!del) return;
    setBusy(true);
    const r = await fetch(`/api/admin/library/${del.id}`, { method: 'DELETE' });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { toast(j.error || 'Could not delete.'); return; }
    setList((l) => (l || []).filter((x) => x.id !== del.id));
    setDel(null);
    toast('Lesson deleted');
  }
  return (
    <>
      <label className="field adm-search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons" aria-label="Search lessons" /></label>
      {err ? <p className="err adm-pad">{err}</p> : !list ? <p className="muted adm-pad">Loading <span className="dots"><i /><i /><i /></span></p> : (
        <ul className="adm-list">
          {list.map((l) => (
            <li key={l.id} className="adm-lesson">
              <Link href={`/l/${l.id}`} className="adm-main"><b>{l.title || l.query}</b><span>{l.by || 'Unknown'} · {day(l.created_at)}</span><span>{l.status} · {l.step_count ?? 0} steps · {l.plays ?? 0} plays</span></Link>
              <button className="btn adm-del" onClick={() => setDel(l)}>Delete</button>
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
    </>
  );
}

/** Owner only: users, library and costs. Every API behind it checks the owner on the server too. */
export default function Admin() {
  const { me } = useApp();
  const [tab, setTab] = useState<'users' | 'library' | 'costs'>('users');
  return (
    <main className="screen page" aria-label="Admin">
      <Menu />
      <div className="bar"><b>Admin</b></div>
      {!me ? null : !me.unlimited ? <p className="muted adm-pad">Owners only.</p> : (
        <>
          <div className="seg adm-tabs" role="tablist">
            {(['users', 'library', 'costs'] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'sel' : ''} onClick={() => setTab(k)}>{k === 'users' ? 'Users' : k === 'library' ? 'Library' : 'Costs'}</button>
            ))}
          </div>
          {tab === 'users' ? <Users /> : tab === 'library' ? <Library /> : <CostsView />}
        </>
      )}
    </main>
  );
}
