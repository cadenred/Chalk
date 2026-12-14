'use client';
/*
 * Cloudflare Turnstile, invisible: proves a guest is a real browser before a guest account is made.
 * Real people normally never see anything. If the check decides it needs a tap, the box is moved
 * on screen (it used to stay hidden, which made those browsers time out and fail).
 * Only used when a site key is set (config.turnstileKey).
 */
declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, o: Record<string, unknown>) => string;
      execute: (id: string) => void;
      remove: (id: string) => void;
    };
  }
}

/** Why a check failed. Owner-only detail; users see a plain sheet. */
export type CheckFail = 'load' | 'timeout' | 'error' | 'unsupported';
export type CheckResult = { token: string } | { token: null; why: CheckFail; code?: string };

let loading: Promise<void> | null = null;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ||= new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => { loading = null; rej(new Error('load')); };
    document.head.appendChild(s);
  });
  return loading;
}

const HIDDEN = 'position:fixed;left:-9999px;bottom:0;';
const SHOWN = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:60;padding:16px;border-radius:20px;background:var(--surface,#fff);';

/** One attempt. A one-time token, or the reason it couldn't be had. */
export async function turnstileCheck(siteKey: string): Promise<CheckResult> {
  try {
    await load();
  } catch {
    return { token: null, why: 'load' };
  }
  const ts = window.turnstile;
  if (!ts) return { token: null, why: 'unsupported' };
  const box = document.createElement('div');
  box.style.cssText = HIDDEN;
  document.body.appendChild(box);
  return new Promise<CheckResult>((res) => {
    let id = '';
    let timer: ReturnType<typeof setTimeout>;
    const done = (r: CheckResult) => { clearTimeout(timer); try { if (id) ts.remove(id); } catch { /* ignore */ } box.remove(); res(r); };
    const arm = (ms: number, why: CheckFail) => { clearTimeout(timer); timer = setTimeout(() => done({ token: null, why }), ms); };
    arm(15000, 'timeout');
    try {
      id = ts.render(box, {
        sitekey: siteKey,
        appearance: 'interaction-only',
        execution: 'execute',
        callback: (t: string) => done({ token: t }),
        'error-callback': (code?: unknown) => { done({ token: null, why: 'error', code: code == null ? undefined : String(code).slice(0, 20) }); return true; },
        'timeout-callback': () => done({ token: null, why: 'timeout' }),
        'before-interactive-callback': () => { box.style.cssText = SHOWN; arm(60000, 'timeout'); },
        'after-interactive-callback': () => { box.style.cssText = HIDDEN; },
        'unsupported-callback': () => done({ token: null, why: 'unsupported' }),
      });
      ts.execute(id);
    } catch {
      done({ token: null, why: 'error' });
    }
  });
}

/** Kept for older callers: just the token. */
export async function turnstileToken(siteKey: string): Promise<string | null> {
  const r = await turnstileCheck(siteKey);
  return r.token;
}
