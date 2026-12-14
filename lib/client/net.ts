/* Bad or no network should never freeze the app: every request has a time limit, and offline says so at once. */
export const OFFLINE_MSG = 'You’re offline. This needs a connection.';
export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

export class NetError extends Error {
  constructor(public offline: boolean) { super(offline ? OFFLINE_MSG : 'The connection is too slow right now. Try again.'); }
}

/** fetch with a time limit (default 12s). Throws NetError when offline or too slow.
 *  savedCopy: the service worker may answer from its saved copy, so try even when offline. */
export async function fetchT(input: string, init: RequestInit = {}, ms = 12000, savedCopy = false): Promise<Response> {
  if (isOffline() && !savedCopy) throw new NetError(true);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  init.signal?.addEventListener('abort', () => ctl.abort());
  try { return await fetch(input, { ...init, signal: ctl.signal }); }
  catch (e) { if (init.signal?.aborted) throw e; throw new NetError(isOffline()); }
  finally { clearTimeout(t); }
}

/** Last good copy of something small, for showing at once next time (works offline). */
export function cached<T>(key: string): T | null {
  try { const v = localStorage.getItem(key); return v ? (JSON.parse(v) as T) : null; } catch { return null; }
}
export function keep(key: string, v: unknown) {
  try { if (v == null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage full or private mode */ }
}
