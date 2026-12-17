'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { fetchT, isOffline } from '@/lib/client/net';
import { Icon } from './Icon';

export interface News { id: number; title: string | null; body: string; created_at: string; ends_at: string | null; personal?: boolean; quote?: string | null; photo?: { url: string } | null }

const SEEN_EVT = 'chalk-news-seen';
// One "read up to here" mark per account (two accounts on one phone must not share it).
const seenKey = (me: { email?: string | null; phone?: string | null } | null | undefined) => 'chalk_news_seen:' + (me?.email || me?.phone || 'anon');
const ms = (iso: string) => { const t = Date.parse(iso); return Number.isFinite(t) ? t : 0; };
/** The time up to which this person has read: the later of this phone's mark and the account's. */
function readUpTo(key: string, seenAt: string | null) {
  let local = '';
  try { local = localStorage.getItem(key) || ''; } catch { /* ignore */ }
  return Math.max(ms(local), ms(seenAt || ''));
}
/** Everything up to this message has been read: remember it here and on the account, and tell the + menu to drop its dot. */
function markSeen(createdAt: string, key: string) {
  try { localStorage.setItem(key, createdAt); } catch { /* ignore */ }
  fetch('/api/news', { method: 'POST' }).catch(() => {});
  window.dispatchEvent(new Event(SEEN_EVT));
}
/** Bumps when the app comes back to the front (or every few minutes while open), so new messages show without a reload. */
function useComeBack(): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    const f = () => { if (document.visibilityState === 'visible') setT((x) => x + 1); };
    document.addEventListener('visibilitychange', f);
    window.addEventListener('focus', f);
    const iv = window.setInterval(f, 3 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('focus', f); clearInterval(iv); };
  }, []);
  return t;
}
let cache: { at: number; news: News[]; seenAt: string | null } | null = null;

async function load(): Promise<{ news: News[]; seenAt: string | null } | null> {
  if (cache && Date.now() - cache.at < 20000) return cache;
  if (isOffline()) return null;
  try {
    const r = await fetchT('/api/news', { cache: 'no-store' }, 8000);
    if (!r.ok) return null;
    const j = await r.json();
    cache = { at: Date.now(), news: j.news || [], seenAt: j.seenAt || null };
    return cache;
  } catch { return null; }
}

const SAMPLE_REPLY: News = { id: 0, title: 'About your message', quote: 'The lesson was too fast for me', body: 'Thanks for telling us. We have slowed the pace, and you can press Simpler any time to hear a step again in easier words.', created_at: new Date().toISOString(), ends_at: null, personal: true };
const SAMPLE: News = { photo: { url: '/news/5.webp' }, id: 0, title: 'New: keep going after a lesson', body: 'When a lesson ends, tap Keep going and ask what you want next. Creide carries on on the same board.', created_at: new Date().toISOString(), ends_at: null };

/**
 * A message from Creide pops up once, on the next open. If several came in since, only the newest pops up;
 * the rest are in Help, under What's new. Never during a lesson or onboarding.
 */
export function NewsPopup() {
  const { me, config } = useApp();
  const path = usePathname();
  const [show, setShow] = useState<{ n: News; preview: boolean } | null>(null);
  const tick = useComeBack();
  useEffect(() => {
    if (!me || config?.mode !== 'full') return;
    const pvq = new URLSearchParams(location.search).get('pv');
    const pv = (pvq === 'news' || pvq === 'reply') && me.unlimited;
    if (!pv && (path.startsWith('/l/') || path.startsWith('/welcome') || path.startsWith('/auth') || path === '/login' || path.startsWith('/admin'))) return;
    if (!pv && me.welcome != null && !me.unlimited) return; // the welcome sheet goes first
    let off = false;
    load().then((d) => {
      if (off) return;
      if (pv) { setShow({ n: pvq === 'reply' ? SAMPLE_REPLY : d?.news[0] || SAMPLE, preview: true }); return; }
      if (!d?.news.length || me.unlimited) return;
      const n = d.news[0];
      if (ms(n.created_at) > readUpTo(seenKey(me), d.seenAt)) setShow({ n, preview: false });
    });
    return () => { off = true; };
  }, [me, config, path, tick]);
  if (!show) return null;
  const close = () => {
    if (!show.preview) markSeen(show.n.created_at, seenKey(me));
    setShow(null);
  };
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-label="Message from Creide">
        <div className="grab" />
        {show.n.photo && <NewsPhoto p={show.n.photo} />}
        <h3 className="hand">{show.n.title || 'From Creide'}</h3>
        {show.n.quote && <p className="news-q">You wrote: &ldquo;{show.n.quote}&rdquo;</p>}
        <p className="news-body">{show.n.body}</p>
        <div className="row"><button className="btn pri" onClick={close} autoFocus>Got it</button></div>
      </div>
    </>
  );
}

/** The popup as it looks to the person, for previews in Admin (nothing is sent). */
export function PopupPreview({ title, body, quote, photo }: { title: string; body: string; quote?: string | null; photo?: string | null }) {
  return (
    <div className="sheet-sim" aria-label="Preview of the popup">
      <div className="grab" />
      {photo && <figure className="news-ph"><img src={photo} alt="" /></figure>}
      <h3 className="hand">{title.trim() || 'From Creide'}</h3>
      {quote && <p className="news-q">You wrote: &ldquo;{quote}&rdquo;</p>}
      <p className="news-body">{body.trim() || 'Your reply shows here.'}</p>
      <div className="row"><span className="btn pri">Got it</span></div>
    </div>
  );
}

/** The picture above a message. */
export function NewsPhoto({ p }: { p: { url: string } }) {
  return (
    <figure className="news-ph">
      <img src={p.url} alt="" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} />
    </figure>
  );
}

/** Help → What's new: every message still running, newest first. */
export function WhatsNew({ empty }: { empty?: string }) {
  const [list, setList] = useState<News[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const { me } = useApp();
  useEffect(() => {
    load().then((d) => {
      setList(d?.news || []);
      if (d?.news.length) markSeen(d.news[0].created_at, seenKey(me)); // opened, so it's read
    });
  }, []);
  if (!list) return null;
  if (!list.length) return <p className="muted">{empty || 'Nothing new right now.'}</p>;
  const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const [first, ...older] = list;
  return (
    <div className="wn">
      <article className="wn-hero">
        {first.photo && <NewsPhoto p={first.photo} />}
        <div className="wn-t">
          <b className="hand">{first.title || 'From Creide'}</b>
          <span className="wn-d">{day(first.created_at)}</span>
          {first.quote && <p className="news-q">You wrote: &ldquo;{first.quote}&rdquo;</p>}
          <p className="wn-p">{first.body}</p>
        </div>
      </article>
      {older.length > 0 && <div className="wn-k">Earlier</div>}
      {older.map((n) => {
        const o = openId === n.id;
        return (
          <div key={n.id} className={'wn-row' + (o ? ' open' : '')}>
            <button aria-expanded={o} onClick={() => setOpenId(o ? null : n.id)}>
              {n.photo && !o && <img className="wn-th" src={n.photo.url} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = 'none'; }} />}
              <span className="wn-tt"><b className="hand">{n.title || 'From Creide'}</b><small>{day(n.created_at)}</small></span>
              <Icon name={o ? 'close' : 'plus'} />
            </button>
            {o && <>{n.photo && <NewsPhoto p={n.photo} />}{n.quote && <p className="news-q">You wrote: &ldquo;{n.quote}&rdquo;</p>}<p className="wn-p">{n.body}</p></>}
          </div>
        );
      })}
    </div>
  );
}

/** How many messages are newer than the last one this person saw (for the + menu). */
export function useUnseenNews(): number {
  const { me, config } = useApp();
  const [n, setN] = useState(0);
  const tick = useComeBack();
  useEffect(() => {
    if (!me || config?.mode !== 'full' || me.unlimited) return;
    let off = false;
    load().then((d) => {
      if (!d || off) return;
      const seen = readUpTo(seenKey(me), d.seenAt);
      setN(d.news.filter((x) => ms(x.created_at) > seen).length);
    });
    const clear = () => setN(0);
    window.addEventListener(SEEN_EVT, clear);
    return () => { off = true; window.removeEventListener(SEEN_EVT, clear); };
  }, [me, config, tick]);
  return n;
}
