'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';
import { byStudy } from '@/lib/study';

interface Item { id: string; slug?: string | null; title: string; subject?: string | null; step_count?: number | null; duration_s?: number | null }

const mins = (s?: number | null) => (s ? `${Math.max(1, Math.round(s / 60))} min` : '');

export default function Library() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const { me } = useApp();
  // What they study (from onboarding) puts matching lessons first when browsing; search keeps its own order.
  const [study, setStudy] = useState<string | null>(null);
  // accounts keep it on the server (per account); only local mode uses this device's copy
  useEffect(() => { try { setStudy(me?.signedIn ? me.study ?? null : localStorage.getItem('chalk_study')); } catch { setStudy(me?.study ?? null); } }, [me]);
  const shown = items && !q.trim() ? byStudy(items, study) : items;
  useEffect(() => {
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch('/api/lessons' + (q.trim() ? '?q=' + encodeURIComponent(q.trim()) : ''), { signal: ctl.signal })
        .then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => {});
    }, q ? 300 : 0);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);
  return (
    <main className="screen page" aria-label="Library">
      <Menu />
      <div className="bar"><b>Library</b></div>
      <input className="search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search lessons" aria-label="Search lessons" />
      {shown && shown.length === 0 && <p className="empty">Nothing yet. Ask for it on the home screen.</p>}
      {shown && shown.length > 0 && (
        <ul className="lib">
          {shown.map((l) => (
            <li key={l.id}>
              <Link href={`/l/${l.slug || l.id}`}>
                <span className="t"><b>{l.title}</b><span>{[l.subject, l.step_count ? `${l.step_count} steps` : '', mins(l.duration_s)].filter(Boolean).join(' · ')}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
