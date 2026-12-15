'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';

interface Item { id: string; title: string; step: number | null; frac: number; steps: number | null; done: boolean; open: boolean; writing: boolean; mine: boolean; at: string }
const KEY = 'chalk_mine';
const ago = (iso: string) => { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`; };

/** Like chat history: every lesson you started, in one list with a search. Resume any at the exact spot. */
export default function MyLessons() {
  const { me, config } = useApp();
  const [items, setItems] = useState<Item[] | null>(null);
  const [q, setQ] = useState('');
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    // show the last copy at once (works offline), then refresh
    try { const c = localStorage.getItem(KEY); if (c) setItems(JSON.parse(c)); } catch { /* ignore */ }
    fetch('/api/lessons/mine', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      setItems(j.items || []);
      try { localStorage.setItem(KEY, JSON.stringify(j.items || [])); } catch { /* full */ }
    }).catch(() => { setOffline(true); setItems((cur) => cur ?? []); });
  }, [me?.signedIn, me?.guest]);
  // one list: a lesson never finishes, it can always go on. Newest first, the progress bar shows how far you got.
  const needle = q.trim().toLowerCase();
  const list = (items || []).filter((i) => !needle || i.title.toLowerCase().includes(needle));
  const href = (i: Item) => (i.open ? `/l/${encodeURIComponent(i.id)}?step=${i.step ?? 0}${i.frac > 0.03 ? `&at=${i.frac.toFixed(2)}` : ''}${i.writing ? '&live=1' : ''}` : `/l/${encodeURIComponent(i.id)}`);
  return (
    <main className="screen page wide" aria-label="My lessons">
      <Menu />
      <div className="bar"><b>My lessons</b></div>
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your lessons" aria-label="Search your lessons" />
      {offline && <p className="muted" style={{ margin: '4px 8px' }}>You&rsquo;re offline. This is the list from your last visit.</p>}
      {config?.mode === 'full' && me && !me.signedIn && !me.guest && <p className="empty">Your lessons show here once you start one.</p>}
      {items === null ? <p className="muted" style={{ margin: 20 }}>Loading <span className="dots"><i /><i /><i /></span></p>
        : list.length === 0 ? <p className="empty">{needle ? 'No lesson of yours matches that.' : 'Lessons you start show here, ready to pick up where you left off.'}</p>
        : (
          <ul className="lib">
            {list.map((i) => (
              <li key={i.id}>
                <Link href={href(i)}>
                  <span className="t">
                    <b>{i.title}</b>
                    <span>{i.open ? `Step ${(i.step ?? 0) + 1}${i.steps ? ` of ${i.steps}` : ''}` : i.steps ? `Step ${i.steps} of ${i.steps}` : 'Watched'}{i.writing ? ' · still being written' : ''} · {ago(i.at)}</span>
                     {i.steps ? <span aria-hidden="true" style={{ display: 'block', height: 3, borderRadius: 2, background: 'var(--panel2)', marginTop: 8, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${i.open ? Math.round(((i.step ?? 0) + i.frac) / i.steps * 100) : 100}%`, background: 'var(--dim)' }} /></span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </main>
  );
}
