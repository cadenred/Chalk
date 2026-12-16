'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { Icon } from './Icon';
import { WhatsNew, useUnseenNews } from './News';
import { openInstall, useInstall } from './Install';
import { passLeft } from '@/lib/plans';

/** Owner only: new feedback since they last opened Admin → Feedback (gold dot). */
function useNewFeedback(on: boolean): number {
  const [n, setN] = useState(0);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!on) return;
    const f = () => { if (document.visibilityState === 'visible') setT((x) => x + 1); };
    document.addEventListener('visibilitychange', f);
    window.addEventListener('focus', f);
    const iv = window.setInterval(f, 3 * 60 * 1000);
    const clear = () => setN(0);
    window.addEventListener('chalk-admin-fb-seen', clear);
    return () => { document.removeEventListener('visibilitychange', f); window.removeEventListener('focus', f); clearInterval(iv); window.removeEventListener('chalk-admin-fb-seen', clear); };
  }, [on]);
  useEffect(() => {
    if (!on) return;
    let since = '';
    try { since = localStorage.getItem('chalk_admin_fb_seen') || ''; } catch { /* ignore */ }
    let off = false;
    fetch('/api/admin/feedback/new?since=' + encodeURIComponent(since), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j) setN(j.count || 0); }).catch(() => {});
    return () => { off = true; };
  }, [on, t]);
  return n;
}

/** The floating + menu, pinned to the top-left. */
export function Menu() {
  const [open, setOpen] = useState(false);
  const { me, config } = useApp();
  const [news, setNews] = useState(false);
  const [going, setGoing] = useState<string | null>(null); // the row just tapped: it stays lit until the next page is up
  const unseen = useUnseenNews();
  const passEnd = me?.pass ? new Date(me.pass.until).getTime() - Date.now() : 0;
  const lastDays = !!me?.pass && passEnd < 2 * 864e5;
  const { can: canInstall } = useInstall();
  const router = useRouter();
  const path = usePathname();
  // owner previews (Admin → Previews): ?pv=upgrade shows the Upgrade pill, ?pv=newdot the gold "new" dots
  const [pvm, setPvm] = useState<string | null>(null);
  useEffect(() => { if (me?.unlimited) setPvm(new URLSearchParams(location.search).get('pv')); }, [me?.unlimited, path]);
  const showUpgrade = (config?.mode === 'full' && !!me?.signedIn && !me.guest && !me.pass && !me.unlimited && path === '/') || (pvm === 'upgrade' && path === '/'); // Home only, signed in, no pass
  const fbNew = useNewFeedback(!!me?.unlimited && config?.mode === 'full');
  const hasNew = unseen > 0 || fbNew > 0 || pvm === 'newdot';
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  useEffect(() => { setOpen(false); setGoing(null); }, [path]);
  return (
    <div ref={ref}>
      <nav className={'menu' + (open ? '' : ' off')} aria-label="Menu" aria-hidden={!open}>
        <button tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); if (path === '/') document.getElementById('q')?.focus(); else router.push('/?new=1'); }}>
          <span className="ic"><Icon name="lesson" /></span>New lesson
        </button>
        <Link tabIndex={open ? 0 : -1} href="/library" className={going === "/library" ? "go" : undefined} onClick={() => setGoing("/library")}><span className="ic"><Icon name="book" /></span>Library</Link>
        <Link tabIndex={open ? 0 : -1} href="/lessons" className={going === "/lessons" ? "go" : undefined} onClick={() => setGoing("/lessons")}><span className="ic"><Icon name="list" /></span>My lessons</Link>
        <Link tabIndex={open ? 0 : -1} href="/credits" className={going === "/credits" ? "go" : undefined} onClick={() => setGoing("/credits")}><span className="ic"><Icon name="coin" /></span>Plans{me?.pass ? (lastDays ? <em className="hi">{passEnd < 864e5 ? 'Ends today' : 'Ends tomorrow'} · Renew</em> : <em>{me.pass.name} · {passLeft(me.pass.until).replace(' left', '')}</em>) : null}</Link>
        <button tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); setNews(true); }}>
          <span className="ic"><Icon name="lesson" /></span>What&rsquo;s new{unseen > 0 || pvm === 'newdot' ? <i className="newdot" aria-label="New" /> : null}
        </button>
        <Link tabIndex={open ? 0 : -1} href="/account" className={going === "/account" ? "go" : undefined} onClick={() => setGoing("/account")}><span className="ic"><Icon name="user" /></span>Account{fbNew > 0 ? <i className="newdot" aria-label="New feedback" /> : null}</Link>
        {canInstall ? <button tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); openInstall(); }}><span className="ic"><Icon name="install" /></span>Install Chalk</button> : null}
      </nav>
      {showUpgrade && !open && <Link href="/credits" className="upgrade">Upgrade</Link>}
      {news && (
        <>
          <div className="scrim" onClick={() => setNews(false)} />
          <div className="sheet" role="dialog" aria-label="What's new">
            <div className="grab" />
            <h3 className="hand">What&rsquo;s new</h3>
            <WhatsNew empty="Nothing new right now." />
          </div>
        </>
      )}
      <button className="round silver fab" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'close' : 'plus'} />
        {hasNew && !open && <i className="newdot" aria-hidden="true" />}
      </button>
    </div>
  );
}
