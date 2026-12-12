'use client';
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientConfig } from '../types';
import { setServerTts, initSpeech } from '../player/voice';
import { uuid } from './uuid';
import { InstallSheet, offerInstall } from '@/components/Install';
import { Onboarding } from '@/components/Onboarding';
import { usePathname } from 'next/navigation';

export interface Me { signedIn: boolean; local?: boolean; phone?: string | null; email?: string | null; freeLessons: number | null; credits: number | null; unlimited?: boolean; welcome?: number; pass?: { name: string; until: string } | null; name?: string | null; avatar?: string | null; adminOff?: 'local' | 'no_owners' | null; onboard?: boolean; study?: string | null }
export interface ResumeItem { id: string; title: string; step: number; at?: string }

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
    tRef.current = window.setTimeout(() => setToastOn(false), 2600);
  }, []);

  const refreshMe = useCallback(async () => {
    try {
      const r = await fetch('/api/me', { cache: 'no-store' });
      const j = (await r.json()) as Me;
      setMe(j);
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
    fetch('/api/config').then((r) => r.json()).then((c: ClientConfig) => { setConfig(c); setServerTts(c.tts); }).catch(() => {});
    refreshMe();
    try { const r = localStorage.getItem(RESUME_KEY); if (r) setResume(JSON.parse(r)); } catch { /* ignore */ }
    fetch('/api/progress').then((r) => r.json()).then((j) => {
      const it = j?.item as ResumeItem | null;
      if (it && it.step != null) {
        setResume((cur) => (!cur || (it.at && (!cur.at || it.at > cur.at)) ? it : cur));
      }
    }).catch(() => {});
  }, [refreshMe]);

  const supabase = useCallback(() => {
    if (!config || config.mode !== 'full' || !config.supabaseUrl || !config.supabaseKey) return null;
    if (!sbRef.current) sbRef.current = createBrowserClient(config.supabaseUrl, config.supabaseKey);
    return sbRef.current;
  }, [config]);

  const saveResume = useCallback((r: ResumeItem | null, lessonId?: string) => {
    const at = new Date().toISOString();
    if (r) { const v = { ...r, at }; setResume(v); localStorage.setItem(RESUME_KEY, JSON.stringify(v)); }
    else {
      setResume((cur) => (cur && lessonId && cur.id !== lessonId ? cur : null));
      try { const cur = JSON.parse(localStorage.getItem(RESUME_KEY) || 'null'); if (!cur || !lessonId || cur.id === lessonId) localStorage.removeItem(RESUME_KEY); } catch { /* ignore */ }
    }
    const id = r?.id ?? lessonId;
    if (id) fetch('/api/progress', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, title: r?.title ?? '', step: r ? r.step : null }) }).catch(() => {});
  }, []);

  // ---- First-run order: onboarding, then the welcome sheet, then the install offer. Never stacked. ----
  const path = usePathname();
  const [onb, setOnb] = useState(false);
  const [lessonFromOnb, setLessonFromOnb] = useState(false);
  const onbDecided = useRef<string | null>(null); // which account we last decided for
  useEffect(() => {
    if (!me || !config) return;
    const who = me.local ? 'local' : me.signedIn ? (me.email || me.phone || 'user') : null;
    if (onbDecided.current === (who ?? 'anon')) return;
    const qs = new URLSearchParams(window.location.search);
    const forced = qs.get('onboarding') === '1';
    if (!forced && (path !== '/' || qs.get('q') || qs.get('landing'))) return; // only on Home, not mid-ask
    // Not signed in yet (e.g. just signed out, or sign-in still finishing): decide later, per account.
    if (!forced && !me.signedIn && !me.local) return;
    let show = forced;
    if (!show && me.signedIn && me.onboard) show = true;
    if (!show && me.local) {
      try { show = localStorage.getItem('chalk_local_in') === '1' && localStorage.getItem('chalk_onboarded') !== '1'; } catch { /* ignore */ }
    }
    onbDecided.current = who ?? 'anon';
    if (show) setOnb(true);
  }, [me, config, path]);
  const onbDone = useCallback((startedLesson: boolean) => {
    setOnb(false);
    setLessonFromOnb(startedLesson);
    if (startedLesson) { try { localStorage.setItem('chalk_install_later', '1'); } catch { /* ignore */ } }
    refreshMe();
    // No welcome sheet coming (and no lesson starting)? Offer install now instead.
    if (!startedLesson && me?.welcome == null) setTimeout(offerInstall, 400);
  }, [me, refreshMe]);
  // A lesson started from onboarding: the install offer waits until they're back on Home.
  useEffect(() => {
    if (path !== '/' || onb) return;
    try {
      if (localStorage.getItem('chalk_install_later') === '1') {
        localStorage.removeItem('chalk_install_later');
        setTimeout(offerInstall, 800);
      }
    } catch { /* ignore */ }
  }, [path, onb]);

  const value = useMemo(() => ({ config, me, refreshMe, toast, supabase, resume, saveResume }), [config, me, refreshMe, toast, supabase, resume, saveResume]);
  return (
    <Ctx.Provider value={value}>
      {children}
      {onb && <Onboarding me={me} config={config} onDone={onbDone} />}
      <Welcome me={me} hold={onb || path !== '/'} skip={lessonFromOnb} />
      <InstallSheet />
      <div className={'toast' + (toastOn ? ' on' : '')} role="status" aria-live="polite">{toastMsg}</div>
    </Ctx.Provider>
  );
}

/** One-time sheet after a new account is made: how many lessons they start with. */
function Welcome({ me, hold, skip }: { me: Me | null; hold: boolean; skip: boolean }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { if (me?.signedIn && !me.unlimited && me.welcome != null) setN(me.welcome); }, [me]);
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
            <h3 className="hand">Your first {n === 1 ? 'lesson is' : `${n} lessons are`} on us</h3>
            <p className="muted">Ask about anything and Chalk builds a lesson just for you. Each new lesson uses one. Lessons already in the library are always free to watch.</p>
          </>
        ) : (
          <>
            <h3 className="hand">Welcome to Chalk</h3>
            <p className="muted">The free lessons on this device were already used by another account. Library lessons are always free to watch, and a pass gives you unlimited lessons made just for you.</p>
          </>
        )}
        <div className="row"><button className="btn pri" onClick={close}>Got it</button></div>
      </div>
    </>
  );
}
