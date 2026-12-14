'use client';
import { useEffect, useState } from 'react';

interface D { total: number; reasons: { k: string; n: number }[]; browsers: { k: string; n: number }[]; last: string | null }
const WORDS: Record<string, string> = {
  load: 'Check script blocked or never loaded',
  timeout: 'Check timed out',
  error: 'Check reported an error',
  unsupported: 'Browser not supported by the check',
  rejected: 'Check passed but sign-in refused the token',
  other: 'Other sign-in error',
};
const word = (k: string) => { const base = k.replace(/ \(.*\)$/, ''); return (WORDS[base] || base) + (k.includes('(') ? ' ' + k.slice(k.indexOf('(')) : ''); };

/** Owner only: how often a guest start fails the quick safety check, and in which browsers. */
export function GuestFails() {
  const [d, setD] = useState<D | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    fetch('/api/admin/guest-fails', { cache: 'no-store' })
      .then(async (r) => { const j = await r.json(); if (!r.ok) setErr(j.error || ''); else setD(j); })
      .catch(() => undefined);
  }, []);
  if (err) return <p className="muted" style={{ margin: '12px 20px' }}>Guest check log: {err}</p>;
  if (!d) return null;
  return (
    <div className="adm-pad">
      <h3>Guest starts that failed the safety check, last 14 days</h3>
      {d.total === 0 ? <p className="muted">None logged.</p> : (
        <>
          <p className="muted">{d.total} in total.</p>
          <ul className="list">{d.reasons.map((r) => <li key={r.k}>{r.n} &middot; {word(r.k)}</li>)}</ul>
          <ul className="list">{d.browsers.map((r) => <li key={r.k}>{r.n} &middot; {r.k}</li>)}</ul>
        </>
      )}
    </div>
  );
}
