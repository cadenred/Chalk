'use client';
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ClientConfig } from '../types';
import { setServerTts, initSpeech } from '../player/voice';

export interface Me { signedIn: boolean; local?: boolean; phone?: string | null; email?: string | null; freeLessons: number | null; credits: number | null; unlimited?: boolean; welcome?: number }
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
    } catch { return null; }
  }, []);

  useEffect(() => {
    // A device id for the light one-free-allowance-per-device limit (hashed on the server).
    if (!/(?:^|;\s*)chalk_dev=/.test(document.cookie)) {
      let id = localStorage.getItem('chalk_dev');
      if (!id) { id = crypto.randomUUID(); localStorage.setItem('chalk_dev', id); }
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

  const value = useMemo(() => ({ config, me, refreshMe, toast, supabase, resume, saveResume }), [config, me, refreshMe, toast, supabase, resume, saveResume]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <Welcome me={me} />
      <div className={'toast' + (toastOn ? ' on' : '')} role="status" aria-live="polite">{toastMsg}</div>
    </Ctx.Provider>
  );
}

/** One-time sheet after a new account is made: how many lessons they start with. */
function Welcome({ me }: { me: Me | null }) {
  const [n, setN] = useState<number | null>(null);
  useEffect(() => { if (me?.signedIn && !me.unlimited && me.welcome != null) setN(me.welcome); }, [me]);
  if (n == null) return null;
  const close = () => setN(null);
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-label="Your lessons">
        <div className="grab" />
        {n > 0 ? (
          <>
            <h3 className="hand">You have {n} new lesson{n === 1 ? '' : 's'}</h3>
            <p className="muted">Each new question you ask becomes a lesson and uses one. Lessons already in the library are yours to watch any time, as often as you like.</p>
          </>
        ) : (
          <>
            <h3 className="hand">Welcome to Chalk</h3>
            <p className="muted">The free lessons on this phone were already used by another account. Library lessons are free to watch, and you can buy more lessons in Credits.</p>
          </>
        )}
        <div className="row"><button className="btn pri" onClick={close}>Got it</button></div>
      </div>
    </>
  );
}
