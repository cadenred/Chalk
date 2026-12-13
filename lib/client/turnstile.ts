'use client';
/*
 * Cloudflare Turnstile, invisible: proves a guest is a real browser before a guest account is made.
 * Real people never see a puzzle. Only used when a site key is set (config.turnstileKey).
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

let loading: Promise<void> | null = null;
function load() {
  if (window.turnstile) return Promise.resolve();
  loading ||= new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => { loading = null; rej(new Error('bot check did not load')); };
    document.head.appendChild(s);
  });
  return loading;
}

/** A one-time token, or null if the check couldn't run (the server's caps still apply). */
export async function turnstileToken(siteKey: string): Promise<string | null> {
  try {
    await load();
    const ts = window.turnstile;
    if (!ts) return null;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:-9999px;bottom:0;';
    document.body.appendChild(box);
    return await new Promise<string | null>((res) => {
      let id = '';
      const done = (t: string | null) => { clearTimeout(timer); try { if (id) ts.remove(id); } catch { /* ignore */ } box.remove(); res(t); };
      const timer = setTimeout(() => done(null), 12000);
      id = ts.render(box, {
        sitekey: siteKey,
        appearance: 'interaction-only',
        execution: 'execute',
        callback: (t: string) => done(t),
        'error-callback': () => done(null),
        'timeout-callback': () => done(null),
      });
      ts.execute(id);
    });
  } catch {
    return null;
  }
}
