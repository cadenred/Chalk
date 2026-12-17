'use client';
import Link from 'next/link';
import { LearnMore } from '@/components/LearnMore';
import { useEffect, useRef, useState } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';
import { byStudy } from '@/lib/study';
import { cached, keep } from '@/lib/client/net';

interface Item { id: string; slug?: string | null; title: string; subject?: string | null; query?: string; step_count?: number | null; duration_s?: number | null; cover?: string | null; cover_credit?: string | null }

const mins = (s?: number | null) => (s ? `${Math.max(1, Math.round(s / 60))} min` : '');
const KEY = 'chalk_lib';
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2);

/** Offline: match the saved list by words in the title, subject and question. */
function localFilter(list: Item[], q: string) {
  const ws = words(q);
  if (!ws.length) return list;
  return list.map((i) => ({ i, n: ws.filter((w) => `${i.title} ${i.subject || ''} ${i.query || ''}`.toLowerCase().includes(w)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => x.i);
}

export default function Library() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [offline, setOffline] = useState(false);
  // the board drawings come in the app's current light or dark colours
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  useEffect(() => { setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'); }, []);
  const all = useRef<Item[]>([]);
  const { me } = useApp();
  // What they study (from onboarding) puts matching lessons first when browsing; search keeps its own order.
  const [study, setStudy] = useState<string | null>(null);
  // accounts keep it on the server (per account); only local mode uses this device's copy
  useEffect(() => { try { setStudy(me?.signedIn ? me.study ?? null : localStorage.getItem('chalk_study')); } catch { setStudy(me?.study ?? null); } }, [me]);
  const shown = items && !q.trim() ? byStudy(items, study) : items;
  // the last list shows at once, even with no connection
  useEffect(() => { const c = cached<Item[]>(KEY); if (c) { all.current = c; setItems((cur) => cur ?? c); } }, []);
  useEffect(() => {
    const ctl = new AbortController();
    const query = q.trim();
    if (query && typeof navigator !== 'undefined' && !navigator.onLine) { setOffline(true); setItems(localFilter(all.current, query)); return; }
    const t = setTimeout(() => {
      const kill = setTimeout(() => ctl.abort(), 8000);
      fetch('/api/lessons' + (query ? '?q=' + encodeURIComponent(query) : ''), { signal: ctl.signal })
        .then((r) => r.json()).then((j) => {
          const list = (j.items || []) as Item[];
          setOffline(false);
          setItems(list);
          if (!query) { all.current = list; keep(KEY, list); }
        })
        .catch(() => { if (ctl.signal.aborted && !navigator.onLine) setOffline(true); setItems(localFilter(all.current, query)); })
        .finally(() => clearTimeout(kill));
    }, query ? 350 : 0);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);
  return (
    <main className="screen page wide" aria-label="Library">
      <Menu />
      <div className="bar"><b>Library</b><LearnMore to="library" label="About the library" /></div>
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by topic, or just describe it" aria-label="Search lessons" />
      {offline && <p className="muted" style={{ margin: '8px' }}>You&rsquo;re offline. Showing lessons saved on this phone&rsquo;s list.</p>}
      {shown === null && <p className="muted" style={{ margin: 20 }}>Loading <span className="dots"><i /><i /><i /></span></p>}
      {shown && shown.length === 0 && <p className="empty">{q.trim() ? 'Nothing matches yet. Ask for it on the home screen and it joins the library.' : 'Nothing yet. Ask for it on the home screen.'}</p>}
      {shown && shown.length > 0 && (
        <ul className="libcards">
          {shown.map((l) => (
            <li key={l.id}>
              <Link href={`/l/${l.slug || l.id}`} className="libcard">
                <span className="lc-t">
                  {l.subject && <span className="lc-s">{l.subject}</span>}
                  <b>{l.title}</b>
                  <span className="lc-m">{[l.step_count ? `${l.step_count} steps` : '', mins(l.duration_s)].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="lc-p" aria-hidden="true">
                  <img src={l.cover || `/api/lessons/${encodeURIComponent(l.id)}/cover?t=${theme}`} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className={l.cover ? '' : 'drawn'}
                    onError={(e) => { const im = e.currentTarget as HTMLImageElement; if (l.cover && !im.dataset.fb) { im.dataset.fb = '1'; im.className = 'drawn'; im.src = `/api/lessons/${encodeURIComponent(l.id)}/cover?t=${theme}`; (im.nextElementSibling as HTMLElement | null)?.remove(); return; } im.style.display = 'none'; }} />
                  {l.cover && l.cover_credit && <small className="lc-cr">{l.cover_credit}</small>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
