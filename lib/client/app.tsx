'use client';
import { mark } from './funnel';
import { NewsPopup } from '@/components/News';
import { cached, fetchT, keep } from './net';
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientConfig } from '../types';
import { setServerTts, initSpeech } from '../player/voice';
import { uuid } from './uuid';
import { ADOPT_KEY } from './signin';
import { InstallSheet, offerInstall } from '@/components/Install';
import { HoverNames } from '@/components/HoverNames';
import { usePathname, useRouter } from 'next/navigation';
import { noteNavigation } from './back';
import { perDay, refillIn } from '@/lib/client/refill';

export interface Me { signedIn: boolean; guest?: boolean; guestLeft?: number; aiMode?: 'auto' | 'gemini' | 'claude'; local?: boolean; phone?: string | null; email?: string | null; freeLessons: number | null; freePerDay?: number; credits: number | null; unlimited?: boolean; welcome?: number; pass?: { name: string; label?: string; until: string } | null; name?: string | null; avatar?: string | null; adminOff?: 'local' | 'no_owners' | null; askPass?: boolean; onboard?: boolean; study?: string | null; setupWarn?: string | null }
export interface ResumeItem { id: string; title: string; step: number; frac?: number; at?: string }

interface AppCtx {
  config: ClientConfig | null;
  me: Me | null;
  refreshMe: () => Promise<Me | null>;
  toast: (m: string) => void;
  supabase: () => SupabaseClient | null;
  resume: ResumeItem | null;
  saveResume: (r: ResumeItem | null, lessonId?: string) => void;
}

const Ctx = createContext<AppCtx | null>(null);
export const useApp = () => useContext(Ctx)!;

const RESUME_KEY = 'chalk-resume';
const CFG_KEY = 'chalk_cfg';
const ME_KEY = 'chalk_me';
/** Used only when the app has never reached the server on this phone: enough to draw every screen. */
const OFFLINE_CONFIG: ClientConfig = { mode: 'full', tts: false, stt: false, ai: true, payments: false, plans: [] };

/** Short one-liners are a small pill; anything longer is a calm panel (no buttons, it leaves by itself). */
const isLong = (m: string) => m.trim().split(/\s+/).length > 6;

/** True when the browser holds a real (not guest) sign-in. The session cookie is readable; its user says if it's anonymous. */
function realSession(): boolean {
  try {
    const parts = document.cookie.split(/;\s*/).filter((c) => /^sb-[^=]*-auth-token(\.\d+)?=/.test(c)).sort();
    if (!parts.length) return false;
    let v = parts.map((c) => decodeURIComponent(c.slice(c.indexOf('=') + 1))).join('');
    if (v.startsWith('base64-')) v = atob(v.slice(7).replace(/-/g, '+').replace(/_/g, '/'));
    const u = JSON.parse(v)?.user;
    return !!u && !u.is_anonymous;
  } catch { return false; }
}

/** This phone may be running an older saved copy of the app. If the server is on a newer build, drop the saved pages and reload once. */
function refreshIfOld(serverBuild?: string) {
  const mine = process.env.NEXT_PUBLIC_BUILD;
  if (!serverBuild || !mine || serverBuild === mine) return;
  try {
    if (sessionStorage.getItem('chalk_refreshed') === serverBuild) return; // once per new build, never a loop
    sessionStorage.setItem('chalk_refreshed', serverBuild);
  } catch { return; }
  (async () => {
    try {
      const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
      if (window.caches) await Promise.all(['chalk-pages', 'chalk-lists'].map((k) => caches.delete(k)));
    } catch { /* ignore */ }
    location.reload();
  })();
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<ClientConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [toastMsg, setToastMsg] = useState('');
  const [toastOn, setToastOn] = useState(false);
  const [resume, setResume] = useState<ResumeItem | null>(null);
  const sbRef = useRef<SupabaseClient | null>(null);
  const tRef = useRef<number>(0);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    setToastOn(true);
    clearTimeout(tRef.current);
    tRef.current = window.setTimeout(() => setToastOn(false), isLong(m) ? 4200 : 2600);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const r = await fetchT('/api/me', { cache: 'no-store' }, 8000);
      const j = (await r.json()) as Me;
      setMe(j);
      keep(ME_KEY, j);
      return j;
    } catch {
      // can't reach the server: treat as signed out rather than leaving the page blank
      const out: Me = { signedIn: false, freeLessons: null, credits: null };
      setMe((cur) => cur ?? out);
      return null;
    }
  }, []);

  useEffect(() => {
    // A device id for the light one-free-allowance-per-device limit (hashed on the server).
    if (!/(?:^|;\s*)chalk_dev=/.test(document.cookie)) {
      let id = localStorage.getItem('chalk_dev');
      if (!id) { id = uuid(); localStorage.setItem('chalk_dev', id); }
      document.cookie = `chalk_dev=${id}; path=/; max-age=${60 * 60 * 24 * 365 * 5}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    }
    initSpeech();
    // Show the app at once from the last copy (works offline and on slow networks), then refresh.
    const c0 = cached<ClientConfig>(CFG_KEY), m0 = cached<Me>(ME_KEY);
    if (c0) { setConfig(c0); setServerTts(c0.tts); }
    // A saved "signed out" or "guest" copy is wrong right after signing in: skip it and wait for the real answer
    // (the page shows its empty shell meanwhile, not a Log in button that vanishes a second later).
    if (m0 && !(!m0.signedIn && realSession())) setMe(m0);
    fetchT('/api/config', {}, 8000, true).then((r) => r.json()).then((c: ClientConfig) => { setConfig(c); setServerTts(c.tts); keep(CFG_KEY, c); refreshIfOld(c.build); })
      .catch(() => setConfig((cur) => cur ?? OFFLINE_CONFIG));
    refreshMe();
    // Look for a newer version again whenever the app comes back to the front (at most once a minute).
    let lastCheck = Date.now();
    const recheck = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 60_000 || !navigator.onLine) return;
      lastCheck = Date.now();
      fetch('/api/config', { cache: 'no-store' }).then((r) => r.json()).then((c: ClientConfig) => refreshIfOld(c.build)).catch(() => {});
    };
    document.addEventListener('visibilitychange', recheck);
    window.addEventListener('focus', recheck);
    // Warm the offline copy of the main screens, quietly, once the app is idle.
    if (navigator.onLine && 'serviceWorker' in navigator) {
      const warm = () => ['/library', '/lessons', '/account', '/credits'].forEach((u) => fetch(u, { credentials: 'same-origin' }).catch(() => {}));
      const w = window as Window & { requestIdleCallback?: (f: () => void) => void };
      setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(warm) : warm()), 4000);
    }
    try { const r = localStorage.getItem(RESUME_KEY); if (r) setResume(JSON.parse(r)); } catch { /* ignore */ }
    fetch('/api/progress').then((r) => r.json()).then((j) => {
      const it = j?.item as ResumeItem | null;
      if (it && it.step != null) {
        setResume((cur) => (!cur || (it.at && (!cur.at || it.at > cur.at)) ? it : cur));
      }
    }).catch(() => {});
    return () => { document.removeEventListener('visibilitychange', recheck); window.removeEventListener('focus', recheck); };
  }, [refreshMe]);

  const supabase = useCallback(() => {
    if (!config || config.mode !== 'full' || !config.supabaseUrl || !config.supabaseKey) return null;
    if (!sbRef.current) sbRef.current = createBrowserClient(config.supabaseUrl, config.supabaseKey);
    return sbRef.current;
  }, [config]);

  // Guest sign-in, part 2: that Google account already had Chalk, so sign in to it now...
  useEffect(() => {
    if (!config || config.mode !== 'full') return;
    const u = new URL(window.location.href);
    if (u.searchParams.get('relink') !== '1') return;
    const sb = supabase();
    if (!sb) return;
    const nx = u.searchParams.get('next') || '/';
    const next = nx.startsWith('/') && !nx.startsWith('//') ? nx : '/';
    sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } }).catch(() => {});
  }, [config, supabase]);
  // ...and once signed in, move the guest's lesson and progress into the account.
  useEffect(() => {
    if (!me?.signedIn) return;
    let token: string | null = null;
    try { token = localStorage.getItem(ADOPT_KEY); } catch { /* ignore */ }
    if (!token) return;
    try { localStorage.removeItem(ADOPT_KEY); } catch { /* ignore */ }
    fetch('/api/guest/adopt', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
      .then((r) => r.json()).then((j) => { if (j.moved > 0) toast('Your lesson is saved to your account.'); }).catch(() => {});
  }, [me?.signedIn, toast]);

  const saveResume = useCallback((r: ResumeItem | null, lessonId?: string) => {
    const at = new Date().toISOString();
    if (r) { const v = { ...r, at }; setResume(v); localStorage.setItem(RESUME_KEY, JSON.stringify(v)); }
    else {
      setResume((cur) => (cur && lessonId && cur.id !== lessonId ? cur : null));
      try { const cur = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null'); if (!cur || !lessonId || cur.id === lessonId) localStorage.removeItem(RESUME_KEY); } catch { /* ignore */ }
    }
    const id = r?.id ?? lessonId;
    if (id) fetch('/api/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, title: r?.title ?? '', step: r ? r.step : null, ...(r?.frac ? { frac: Math.min(1, Math.max(0, r.frac)) } : {}) }), keepalive: true }).catch(() => {});
  }, []);

  // ---- First-run order: onboarding (its own page, /welcome), then the welcome sheet on Home, then install. ----
  const path = usePathname();
  const router = useRouter();
  const [lessonFromOnb, setLessonFromOnb] = useState(false);
  // remember the previous in-app page, so Back buttons can return there
  const lastPath = useRef<string | null>(null);
  useEffect(() => { if (lastPath.current && lastPath.current !== path) noteNavigation(lastPath.current); lastPath.current = path; }, [path]);
  // Any account that hasn't finished or skipped onboarding goes to it, wherever it lands.
  // (The sign-in callback already sends people there; this catches every other way in.)
  useEffect(() => {
    if (!me || !config || path === '/welcome' || path.startsWith('/auth') || path === '/login') return;
    if (new URLSearchParams(window.location.search).get('landing') === '1') return;
    let go = !!(me.signedIn && me.onboard);
    if (!go && me.local && path === '/') {
      try { go = localStorage.getItem('chalk_local_in') === '1' && localStorage.getItem('chalk_onboarded') !== '1'; } catch { /* ignore */ }
    }
    if (go) {
      const q = new URLSearchParams(window.location.search).get('q');
      router.replace('/welcome' + (q ? '?q=' + encodeURIComponent(q) : ''));
    }
  }, [me, config, path, router]);
  useEffect(() => {
    const h = (e: Event) => {
      const d = (e as CustomEvent<{ started: boolean; navigated?: boolean }>).detail;
      const started = !!d?.started;
      setLessonFromOnb(started);
      if (started || d?.navigated) { try { localStorage.setItem('chalk_install_later', '1'); } catch { /* ignore */ } }
      else if (me?.welcome == null) setTimeout(offerInstall, 600);
      // mark it done locally right away so the redirect above doesn't bounce them back
      setMe((cur) => (cur ? { ...cur, onboard: false } : cur));
      refreshMe();
    };
    window.addEventListener('chalk:onboarded', h);
    return () => window.removeEventListener('chalk:onboarded', h);
  }, [me, refreshMe]);
  // A lesson started from onboarding: the install offer waits until they're back on Home.
  useEffect(() => {
    if (path !== '/') return;
    try {
      if (localStorage.getItem('chalk_install_later') === '1') {
        localStorage.removeItem('chalk_install_later');
        setTimeout(offerInstall, 800);
      }
    } catch { /* ignore */ }
  }, [path]);

  // The on-screen keyboard: how much of the bottom it covers (--kb), so sheets and the question bar sit just above it.
  // The page itself doesn't move unless the keyboard would cover what you're typing in (the browser then lifts it).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    // Chrome on Android (keyboard overlays the page): the visual viewport doesn't shrink, so ask the keyboard itself.
    const vk = (navigator as unknown as { virtualKeyboard?: { overlaysContent: boolean; boundingRect: DOMRect; addEventListener: (t: string, f: () => void) => void; removeEventListener: (t: string, f: () => void) => void } }).virtualKeyboard;
    try { if (vk) vk.overlaysContent = true; } catch { /* ignore */ }
    const set = () => {
      const fromVv = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      const fromVk = vk ? Math.max(0, Math.round(vk.boundingRect?.height || 0)) : 0;
      const kb = Math.max(fromVv, fromVk);
      root.style.setProperty('--kb', `${kb}px`);
      root.classList.toggle('kb', kb > 80);
    };
    // Whatever box you're typing in stays fully visible above the keyboard: sheets are lifted by CSS (--kb),
    // and if the box is still covered (deep in a sheet, low on a page) it's scrolled into view. Nothing moves if it isn't covered.
    let t = 0;
    const ensure = () => {
      const a = document.activeElement as HTMLInputElement | null;
      if (!a || !(a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|file|button|submit|range|color)$/.test(a.type)))) return;
      const r = a.getBoundingClientRect();
      const top = vv.offsetTop + 8, bottom = vv.offsetTop + Math.min(vv.height, window.innerHeight - (parseInt(root.style.getPropertyValue('--kb')) || 0)) - 12;
      if (r.bottom > bottom || r.top < top) a.scrollIntoView({ block: r.height > vv.height * 0.6 ? 'start' : 'center', behavior: 'smooth' });
    };
    const later = (ms: number) => { clearTimeout(t); t = window.setTimeout(ensure, ms); };
    const onResize = () => { set(); later(60); };
    const onFocus = () => later(320); // after the keyboard has slid up
    set();
    vk?.addEventListener('geometrychange', onResize);
    vv.addEventListener('resize', onResize);
    vv.addEventListener('scroll', set);
    document.addEventListener('focusin', onFocus);
    return () => { clearTimeout(t); vk?.removeEventListener('geometrychange', onResize); vv.removeEventListener('resize', onResize); vv.removeEventListener('scroll', set); document.removeEventListener('focusin', onFocus); };
  }, []);
  // the funnel: opened the app (once a day), signed in (once)
  useEffect(() => {
    if (!me || config?.mode !== 'full' || me.unlimited) return;
    let inApp = !!(me.signedIn || me.guest);
    try { inApp = inApp || localStorage.getItem('chalk_local_in') === '1'; } catch { /* ignore */ }
    if (inApp) mark('open');
    if (me.signedIn && !me.guest) mark('signin');
  }, [me, config]);

  const value = useMemo(() => ({ config, me, refreshMe, toast, supabase, resume, saveResume }), [config, me, refreshMe, toast, supabase, resume, saveResume]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <Welcome me={me} hold={path !== '/' || !!me?.onboard} skip={lessonFromOnb} />
      <InstallSheet />
      <HoverNames />
      <NewsPopup />
      <div className={'toast' + (isLong(toastMsg) ? ' long' : '') + (toastOn ? ' on' : '')} role="status" aria-live="polite">{toastMsg}</div>
    </Ctx.Provider>
  );
}

/** One-time sheet after a new account is made: how many lessons they start with. */
function Welcome({ me, hold, skip }: { me: Me | null; hold: boolean; skip: boolean }) {
  const [n, setN] = useState<number | null>(null);
  const daily = me?.freePerDay ?? 2;
  const cap = useContext(Ctx)?.config?.fairUseDay ?? 10;
  useEffect(() => {
    if (me?.signedIn && !me.unlimited && me.welcome != null) setN(me.welcome);
    else if (me?.unlimited && new URLSearchParams(location.search).get('pv') === 'welcome') setN(me.freePerDay ?? 2); // owner preview
  }, [me]);
  // Onboarding already said the first lesson is free and started it: no sheet; install waits for Home.
  useEffect(() => {
    if (skip && n != null) {
      setN(null);
    }
  }, [skip, n]);
  if (n == null || hold) return null;
  const close = () => { setN(null); setTimeout(offerInstall, 350); };
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-label="Your lessons">
        <div className="grab" />
        {n > 0 ? (
          <>
            <h3 className="hand">{perDay(daily)}</h3>
            <p className="muted">Ask about anything and Chalk builds a lesson just for you. You get {daily === 1 ? 'one free new lesson' : `${daily} free new lessons`} every day, and they refill at midnight. Lessons already in the library are always free to watch.</p>
          </>
        ) : (
          <>
            <h3 className="hand">Welcome to Chalk</h3>
            <p className="muted">{daily > 0 ? `This phone's free lessons for today were already used. You get ${perDay(daily)}, and they refill ${refillIn()}. ` : ''}Library lessons are always free to watch, and a pass gives you up to {cap} lessons a day, made just for you.</p>
          </>
        )}
        <div className="row"><button className="btn pri" onClick={close}>Got it</button></div>
      </div>
    </>
  );
}
