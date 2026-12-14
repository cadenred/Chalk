'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Avatar as Photo } from '@/components/Avatar';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { GiftSheet } from '@/components/admin/GiftSheet';
import { KIND_SHORT, type U, ago, getJson, keepScroll, paidLine, plan, restoreScroll, useKept } from '@/lib/client/admin';

type Who = 'all' | 'paid' | 'free';
type Sort = 'new' | 'active' | 'lessons';
type KindF = 'all' | 'direct' | 'converted' | 'guest';

export default function AdminUsers() {
  const [q, setQ] = useKept('users_q', '');
  const [sort, setSort] = useKept<Sort>('users_sort', 'new');
  const [who, setWho] = useKept<Who>('users_who', 'all');
  const [kind, setKind] = useKept<KindF>('users_kind', 'all');
  const [list, setList] = useState<U[] | null>(null);
  const [err, setErr] = useState('');
  const [gift, setGift] = useState(false);
  useEffect(() => { getJson<{ users: U[] }>('/api/admin/users').then((j) => { setList(j.users); restoreScroll(); }, (e) => setErr(e.message)); }, []);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const l = (list || []).filter((u) => (!t || `${u.name || ''} ${u.email || ''} ${u.phone || ''}`.toLowerCase().includes(t))
      && (who === 'all' || (who === 'paid') === (u.paid_pesewas || 0) > 0)
      && (kind === 'all' || u.kind === kind || (kind === 'direct' && u.kind === 'owner')));
    const k = (u: U) => (sort === 'lessons' ? u.lessons : new Date((sort === 'active' ? u.last_seen : u.created_at) || 0).getTime());
    return l.sort((a, b) => k(b) - k(a));
  }, [list, q, sort, who, kind]);
  const seg = <T extends string>(label: string, v: T, set: (x: T) => void, opts: [T, string][]) => (
    <div className="seg adm-seg" role="radiogroup" aria-label={label}>
      {opts.map(([k, l]) => <button key={k} role="radio" aria-checked={v === k} className={v === k ? 'sel' : ''} onClick={() => set(k)}>{l}</button>)}
    </div>
  );
  return (
    <AdminShell>
      {err ? <p className="err adm-pad">{err}</p> : !list ? <Loading /> : (
        <>
          <div className="row adm-pad"><button className="btn" onClick={() => setGift(true)}>Give a pass by email</button></div>
          {gift && <GiftSheet onClose={() => setGift(false)} />}
          <label className="field adm-search"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" aria-label="Search users" /></label>
          {seg<KindF>('Kind of person', kind, setKind, [['all', 'Everyone'], ['direct', 'Signed in'], ['converted', 'Guest, then signed in'], ['guest', 'Guests']])}
          {seg<Who>('Paid or free', who, setWho, [['all', 'Paid and free'], ['paid', 'Paid'], ['free', 'Free']])}
          {seg<Sort>('Sort', sort, setSort, [['new', 'Newest'], ['active', 'Last active'], ['lessons', 'Most lessons']])}
          <p className="muted adm-pad">{shown.length} {shown.length === 1 ? 'person' : 'people'}</p>
          <ul className="adm-list">
            {shown.map((u) => (
              <li key={u.id}>
                <Link className="adm-user" href={`/admin/users/${u.id}`} onClick={keepScroll}>
                  <Photo className="adm-av" url={u.avatar_url} name={u.name || u.email || (u.kind === 'guest' ? 'G' : null)} />
                  <span className="adm-main">
                    <b>{u.name || u.email || u.phone || (u.kind === 'guest' ? 'Guest' : 'No name')}</b>
                    <span>{u.kind ? KIND_SHORT[u.kind] : ''}{u.email && u.name ? ` · ${u.email}` : ''}</span>
                    <span>{plan(u)} · <span className={u.paid_pesewas ? 'adm-paid' : ''}>{paidLine(u)}</span></span>
                    {!!u.net_signups && <span title="New phones that signed up from the same network within a day. Shown only; nobody's free lessons are reduced.">Busy network · {u.net_signups} new phones in a day</span>}
                  </span>
                  <span className="adm-side"><b>{u.lessons}</b><span>lessons</span><span>{ago(u.last_seen)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </AdminShell>
  );
}
