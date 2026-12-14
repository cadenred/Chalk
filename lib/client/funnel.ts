/** The funnel: a few quiet marks (saw the website, tapped Try, opened the app, started or finished a lesson,
 *  signed in). Kept under a random id on this phone, so a visitor who signs in later stays one person.
 *  Never blocks anything; failures are dropped. The owner's own marks are ignored by the server. */
export type Mark = 'landing' | 'try' | 'open' | 'start' | 'done' | 'signin' | 'wait';

function vid(): string {
  try {
    let v = localStorage.getItem('chalk_vid');
    if (!v) {
      const a = new Uint8Array(10);
      crypto.getRandomValues(a);
      v = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem('chalk_vid', v);
    }
    return v;
  } catch { return ''; }
}

const ONCE: Mark[] = ['landing', 'try', 'signin'];

export function mark(k: Mark, extra: { lesson?: string; ms?: number } = {}) {
  if (typeof window === 'undefined') return;
  const v = vid();
  if (!v) return;
  try {
    const once = ONCE.includes(k) ? 'chalk_m_' + k : k === 'open' ? 'chalk_m_open_' + new Date().toISOString().slice(0, 10) : '';
    if (once) {
      if (localStorage.getItem(once)) return;
      localStorage.setItem(once, '1');
      if (k === 'open') for (const key of Object.keys(localStorage)) if (key.startsWith('chalk_m_open_') && key !== once) localStorage.removeItem(key);
    }
  } catch { /* private mode: send anyway */ }
  const body = JSON.stringify({ vid: v, k, ...(extra.lesson ? { lesson: extra.lesson.slice(0, 80) } : {}), ...(extra.ms != null ? { ms: Math.round(Math.min(extra.ms, 600000)) } : {}) });
  try { fetch('/api/visit', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {}); } catch { /* offline */ }
}
