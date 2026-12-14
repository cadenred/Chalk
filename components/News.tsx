'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { fetchT, isOffline } from '@/lib/client/net';

export interface News { id: number; title: string | null; body: string; created_at: string; ends_at: string | null; personal?: boolean; photo?: { url: string; credit: string | null; link: string | null } | null }

const SEEN = 'chalk_news_seen';
let cache: { at: number; news: News[]; seenAt: string | null } | null = null;

async function load(): Promise<{ news: News[]; seenAt: string | null } | null> {
  if (cache && Date.now() - cache.at < 60000) return cache;
  if (isOffline()) return null;
  try {
    const r = await fetchT('/api/news', { cache: 'no-store' }, 8000);
    if (!r.ok) return null;
    const j = await r.json();
    cache = { at: Date.now(), news: j.news || [], seenAt: j.seenAt || null };
    return cache;
  } catch { return null; }
}

const SAMPLE: News = { photo: null, id: 0, title: 'New: keep going after a lesson', body: 'When a lesson ends, tap Keep going and ask what you want next. Chalk carries on on the same board.', created_at: new Date().toISOString(), ends_at: null };

/**
 * A message from Chalk pops up once, on the next open. If several came in since, only the newest pops up;
 * the rest are in Help, under What's new. Never during a lesson or onboarding.
 */
export function NewsPopup() {
  const { me, config } = useApp();
  const path = usePathname();
  const [show, setShow] = useState<{ n: News; preview: boolean } | null>(null);
  useEffect(() => {
    if (!me || config?.mode !== 'full') return;
    const pv = new URLSearchParams(location.search).get('pv') === 'news' && me.unlimited;
    if (!pv && (path.startsWith('/l/') || path.startsWith('/welcome') || path.startsWith('/auth') || path === '/login' || path.startsWith('/admin'))) return;
    if (!pv && me.welcome != null && !me.unlimited) return; // the welcome sheet goes first
    let off = false;
    load().then((d) => {
      if (off) return;
      if (pv) { setShow({ n: d?.news[0] || SAMPLE, preview: true }); return; }
      if (!d?.news.length || me.unlimited) return;
      let local = '';
      try { local = localStorage.getItem(SEEN) || ''; } catch { /* ignore */ }
      const seen = [local, d.seenAt || ''].sort().pop() || '';
      const n = d.news[0];
      if (n.created_at > seen) setShow({ n, preview: false });
    });
    return () => { off = true; };
  }, [me, config, path]);
  if (!show) return null;
  const close = () => {
    if (!show.preview) {
      try { localStorage.setItem(SEEN, show.n.created_at); } catch { /* ignore */ }
      fetch('/api/news', { method: 'POST' }).catch(() => {});
    }
    setShow(null);
  };
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-label="Message from Chalk">
        <div className="grab" />
        {show.n.photo && <NewsPhoto p={show.n.photo} />}
        <h3 className="hand">{show.n.title || 'From Chalk'}</h3>
        <p className="news-body">{show.n.body}</p>
        <div className="row"><button className="btn pri" onClick={close} autoFocus>Got it</button></div>
      </div>
    </>
  );
}

/** The photo above a message, with its photographer and licence. */
export function NewsPhoto({ p }: { p: { url: string; credit: string | null; link: string | null } }) {
  return (
    <figure className="news-ph">
      <img src={p.url} alt="" referrerPolicy="no-referrer" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} />
      {p.credit && <figcaption>{p.link ? <a href={p.link} target="_blank" rel="noopener noreferrer">{p.credit}</a> : p.credit}</figcaption>}
    </figure>
  );
}

/** Help → What's new: every message still running, newest first. */
export function WhatsNew() {
  const [list, setList] = useState<News[] | null>(null);
  useEffect(() => { load().then((d) => setList(d?.news || [])); }, []);
  if (!list?.length) return null;
  return (
    <>
      <h3 className="hand">What&rsquo;s new</h3>
      <ul className="newslist">
        {list.map((n) => (
          <li key={n.id}>
            <b>{n.title || 'From Chalk'}</b>
            <span className="muted">{new Date(n.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>
            <p>{n.body}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
