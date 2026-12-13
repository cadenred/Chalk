'use client';
import Link from 'next/link';
import { Avatar as Photo } from '@/components/Avatar';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from '@/components/Menu';
import { CostsView } from '@/components/CostsView';
import { useApp } from '@/lib/client/app';

/** State that survives leaving Admin (e.g. to watch a lesson) and coming back with Back. */
function useKept<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    if (typeof window === 'undefined') return init;
    try { const s = sessionStorage.getItem('adm_' + key); return s ? (JSON.parse(s) as T) : init; } catch { return init; }
  });
  const set = useCallback((x: T) => { setV(x); try { sessionStorage.setItem('adm_' + key, JSON.stringify(x)); } catch { /* ignore */ } }, [key]);
  return [v, set];
}
/** Put the page back where it was, once the list has loaded. */
function restoreScroll() {
  try {
    const y = Number(sessionStorage.getItem('adm_scroll') || 0);
    sessionStorage.removeItem('adm_scroll');
    if (y > 0) requestAnimationFrame(() => window.scrollTo(0, y));
  } catch { /* ignore */ }
}
const keepScroll = () => { try { sessionStorage.setItem('adm_scroll', String(window.scrollY)); } catch { /* ignore */ } };

interface U {
  id: string; name: string | null; email: string | null; phone: string | null; avatar_url: string | null;
  created_at: string; last_seen: string | null; free_lessons: number; net_signups?: number; credits: number; pass_until: string | null; pass_name: string | null; lessons: number;
  paid_pesewas?: number; paid_count?: number;
}
interface L { id: string; title: string | null; query: string; status: string; plays?: number; step_count: number | null; created_at: string; by?: string | null; charge?: string | null; usd?: number; state?: string; written?: number; hidden?: boolean; hidden_reason?: string | null; error?: string | null; ai?: string | null }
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
    return `${u.pass_name || 'Pass'} · ${d} day${d > 1 ? 's' : ''}`;
  }
  // free_lessons = free new lessons left today (daily allowance, shared by accounts on one phone)
  if (u.credits) return `Starter · ${u.credits} left` + (u.free_lessons ? ` · ${u.free_lessons} free today` : '');
  return u.free_lessons ? `Free · ${u.free_lessons} left today` : 'Free · none left today';
}
const paidLine = (u: U) => (u.paid_pesewas ? `Paid GH₵ ${(u.paid_pesewas / 100).toFixed(0)}${(u.paid_count || 0) > 1 ? ` · ${u.paid_count} payments` : ''}` : 'Never paid');

function Avatar({ u }: { u: U }) {
  return <Photo className="adm-av" url={u.avatar_url} name={u.name || u.email} />;
}

function Users() {
  const [q, setQ] = useKept('users_q', '');
  const [sort, setSort] = useKept<'new' | 'active' | 'lessons'>('users_sort', 'new');
  const [who, setWho] = useKept<'all' | 'paid' | 'free'>('users_who', 'all');
  const [list, setList] = useState<U[] | null>(null);
  const [err, setErr] = useState('');
  const [open, setOpenRaw] = useState<Detail | null>(null);
  const [openId, setOpenId] = useKept<string | null>('users_open', null); // reopen the user you were looking at after Back
  const setOpen = useCallback((d: Detail | null | ((o: Detail | null) => Detail | null)) => {
    setOpenRaw((cur) => { const next = typeof d === 'function' ? d(cur) : d; setOpenId(next?.user.id ?? null); return next; });
  }, [setOpenId]);
  useEffect(() => {
    fetch('/api/admin/users', { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) setErr(j.error || 'Could not load users.'); else { setList(j.users); restoreScroll(); if (openId) show(openId); } }).catch(() => setErr('Could not load users.'));
  }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = (list || []).filter((u) => (!t || `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(t))
      && (who === 'all' || (who === 'paid') === (u.paid_pesewas || 0) > 0));
    const k = (u: U) => (sort === 'lessons' ? u.lessons : new Date((sort === 'active' ? u.last_seen : u.created_at) || 0).getTime());
    return l.sort((a, b) => k(b) - k(a));
  }, [list, q, sort, who]);
  async function show(id: string) {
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
      <div className="seg adm-seg" role="radiogroup" aria-label="Paid or free">
        {(['all', 'paid', 'free'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={who === k} className={who === k ? 'sel' : ''} onClick={() => setWho(k)}>{k === 'all' ? 'Everyone' : k === 'paid' ? 'Paid' : 'Free'}</button>
        ))}
      </div>
      <p className="muted adm-pad">{shown.length} user{shown.length === 1 ? '' : 's'}</p>
      <ul className="adm-list">
        {shown.map((u) => (
          <li key={u.id}>
            <button className="adm-user" onClick={() => show(u.id)}>
              <Avatar u={u} />
              <span className="adm-main"><b>{u.name || u.email || u.phone || 'No name'}</b><span>{u.email || u.phone || ''}</span><span>{plan(u)}</span><span className={u.paid_pesewas ? 'adm-paid' : ''}>{paidLine(u)}</span>{!!u.net_signups && <span title="New phones that signed up from the same network within a day. Shown only; nobody's free lessons are reduced.">Busy network · {u.net_signups} new phones in a day</span>}</span>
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
              <li><span>Paid</span><span>{paidLine(open.user)}</span></li>
              <li><span>Signed up</span><span>{day(open.user.created_at)}</span></li>
              <li><span>Last active</span><span>{ago(open.user.last_seen)}</span></li>
              <li><span>New lessons</span><span>{open.lessons.length}</span></li>
              <li><span>Questions asked</span><span>{open.questions}</span></li>
              <li><span>AI cost so far</span><span>{money(open.totalUsd)}</span></li>
              <li><span>Onboarding</span><span>{open.onboarded ? 'Done' : open.onboarded === false ? 'Not yet' : 'Not recorded'}</span></li>
            </ul>
            <h2 className="sec">Lessons</h2>
            <ul className="rules">
              {open.lessons.length ? open.lessons.map((l) => (
                <li key={l.id}><Link href={`/l/${l.id}`} onClick={keepScroll}>{l.title || l.query}</Link><span>{day(l.created_at)} · {l.charge || 'free'} · {money(l.usd || 0)}</span></li>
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

/** The real state of a lesson: complete, failed, still being written, or abandoned part-way. */
function stateLine(l: L) {
  const total = l.step_count ?? 0;
  if (l.state === 'complete' || l.status === 'complete') return `Complete · ${total} steps`;
  if (l.status === 'failed') return `Failed · ${l.written ?? 0} steps written · not in library`;
  if (l.state === 'writing') return `Writing now · ${l.written ?? 0}${total ? ` of ${total}` : ''} steps`;
  return `Unfinished · ${l.written ?? 0}${total ? ` of ${total}` : ''} steps · not in library`;
}

function Library() {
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
  async function toggleHidden(l: L) {
    const hidden = !l.hidden;
    const r = await fetch(`/api/admin/library/${l.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ hidden }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'Could not change it.'); return; }
    setList((cur) => (cur || []).map((x) => (x.id === l.id ? { ...x, hidden, hidden_reason: hidden ? 'admin' : null } : x)));
    toast(hidden ? 'Hidden from the library' : 'Back in the library');
  }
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
              <Link href={`/l/${l.id}`} className="adm-main" onClick={keepScroll}>
                <b>{l.title || l.query}</b>
                <span>{l.by || 'Unknown'} · {day(l.created_at)}{l.charge ? ` · paid with ${l.charge}` : ''}</span>
                <span>{stateLine(l)} · {l.plays ?? 0} plays{l.ai ? ` · ${l.ai}` : ''}</span>
                {l.hidden && <span className="adm-paid">Not in library · {l.hidden_reason === 'sensitive' ? 'sensitive topic' : 'hidden by you'}</span>}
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
    </>
  );
}

/** Owner only: users, library and costs. Every API behind it checks the owner on the server too. */
interface PayRow { reference: string; user: string; email: string | null; what: string; ghs: number; method: string; status: string; at: string }

/** Every payment, newest first, with revenue on top. Only verified successful payments count. */
function Payments() {
  const [data, setData] = useState<{ payments: PayRow[]; revenue: { today: number; week: number; all: number; paidCount: number } } | null>(null);
  const [err, setErr] = useState('');
  const [only, setOnly] = useState<'all' | 'success' | 'other'>('all');
  useEffect(() => {
    fetch('/api/admin/payments', { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) setErr(j.error || 'Could not load payments.'); else setData(j); }).catch(() => setErr('Could not load payments.'));
  }, []);
  if (err) return <p className="err adm-pad">{err}</p>;
  if (!data) return <p className="muted adm-pad">Loading <span className="dots"><i /><i /><i /></span></p>;
  const ced = (n: number) => `GH₵ ${n.toFixed(n % 1 ? 2 : 0)}`;
  const rows = data.payments.filter((p) => only === 'all' || (only === 'success') === (p.status === 'success'));
  return (
    <>
      <div className="nums adm-rev">
        <div><b>{ced(data.revenue.today)}</b><span>today</span></div>
        <div><b>{ced(data.revenue.week)}</b><span>last 7 days</span></div>
        <div><b>{ced(data.revenue.all)}</b><span>all time · {data.revenue.paidCount} paid</span></div>
      </div>
      <div className="seg adm-seg" role="radiogroup" aria-label="Status">
        {(['all', 'success', 'other'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={only === k} className={only === k ? 'sel' : ''} onClick={() => setOnly(k)}>{k === 'all' ? 'All' : k === 'success' ? 'Successful' : 'Failed or pending'}</button>
        ))}
      </div>
      <ul className="adm-list">
        {rows.length ? rows.map((p) => (
          <li key={p.reference} className="adm-pay">
            <span className="adm-main"><b>{p.user}</b><span>{p.what} · {p.method}</span><span>{new Date(p.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {p.reference}</span></span>
            <span className="adm-side"><b>{ced(p.ghs)}</b><span className={p.status === 'success' ? 'adm-paid' : ''}>{p.status}</span></span>
          </li>
        )) : <li className="muted adm-pad">No payments yet.</li>}
      </ul>
    </>
  );
}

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
    <div className="adm-pad">
      <p className="muted" style={{ margin: '14px 0 0', fontSize: 13 }}>AI for your own lessons (testing; nobody else is affected)</p>
      <div className="seg" role="radiogroup" aria-label="AI for your own lessons" style={{ marginTop: 8 }}>
        {opts.map(([k, label, ok]) => (
          <button key={k} role="radio" aria-checked={v.mode === k} className={v.mode === k ? 'sel' : ''} disabled={!ok} onClick={() => pick(k)}>{label}</button>
        ))}
      </div>
    </div>
  );
}

export default function Admin() {
  const { me } = useApp();
  const [tab, setTab] = useKept<'users' | 'payments' | 'library' | 'costs'>('tab', 'users');
  return (
    <main className="screen page" aria-label="Admin">
      <Menu />
      <div className="bar"><b>Admin</b>{me?.unlimited && <Link href="/welcome?preview=1&step=0" className="adm-preview" onClick={keepScroll}>Preview onboarding</Link>}</div>
      {!me ? null : !me.unlimited ? <p className="muted adm-pad">Owners only.</p> : (
        <>
          <AiSwitch />
          <div className="seg adm-tabs" role="tablist">
            {(['users', 'payments', 'library', 'costs'] as const).map((k) => (
              <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'sel' : ''} onClick={() => setTab(k)}>{k === 'users' ? 'Users' : k === 'payments' ? 'Payments' : k === 'library' ? 'Library' : 'Costs'}</button>
            ))}
          </div>
          {tab === 'users' ? <Users /> : tab === 'payments' ? <Payments /> : tab === 'library' ? <Library /> : <CostsView />}
        </>
      )}
    </main>
  );
}
