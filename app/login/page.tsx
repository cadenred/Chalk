'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { loginEmail, toE164 } from '@/lib/phone';
import { GoogleG } from '@/components/GoogleG';

/** Continue with Google. Owner numbers (and older phone accounts) can still use phone + password. */
function Login() {
  const { config, supabase, refreshMe } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const next = sp.get('next') || '/';
  // Phone + password is for the owner only, behind a private link: /login?owner=1
  const ownerLink = sp.get('owner') === '1';
  const usePhone = ownerLink;
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState(sp.get('err') || '');
  const [busy, setBusy] = useState(false);

  async function google() {
    const sb = supabase();
    if (!sb) { setErr('Sign-in is not set up on this server yet.'); return; }
    setBusy(true); setErr('');
    const safe = next.startsWith('/') && !next.startsWith('//') ? next : '/';
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(safe)}`, queryParams: { prompt: 'select_account' } },
    });
    if (error) { setBusy(false); setErr(error.message); }
  }

  async function go(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb) { setErr('Sign-in is not set up on this server yet.'); return; }
    const p = toE164(phone);
    if (!p) { setErr('Enter your phone number, e.g. 024 123 4567.'); return; }
    if (password.length < 6) { setErr('Use a password of at least 6 characters.'); return; }
    setBusy(true); setErr('');
    const email = loginEmail(p);
    let { error } = await sb.auth.signInWithPassword({ email, password });
    if (error) {
      // Not signed up yet? Make the account, then sign in.
      const r = await fetch('/api/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone: p, password }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setBusy(false); setErr(j.error || 'Could not sign in.'); return; }
      if (j.exists) { setBusy(false); setErr('Wrong password for this number.'); return; }
      ({ error } = await sb.auth.signInWithPassword({ email, password }));
      if (error) { setBusy(false); setErr(error.message); return; }
    }
    await refreshMe();
    router.replace(next.startsWith('/') ? next : '/');
  }

  if (config && config.mode !== 'full') {
    return (
      <main className="login">
        <div className="mark">chalk</div>
        <p className="muted" style={{ textAlign: 'center' }}>This server runs in local mode, so there are no accounts.</p>
        <button className="btn pri" style={{ marginTop: 18 }} onClick={() => router.replace('/')}>Back</button>
      </main>
    );
  }

  return (
    <main className="login">
      <div className="mark">chalk</div>
      {!usePhone ? (
        <>
          <button className="btn pri gbtn" style={{ width: '100%', height: 52 }} onClick={google} disabled={busy}>{busy ? 'One moment…' : <><GoogleG />Continue with Google</>}</button>
          <p className="login-note">Chalk keeps your Google name, email and photo, plus the lessons and questions you make. Help lists everything.</p>
        </>
      ) : (
        <>
          <form onSubmit={go}>
            <input className="inp" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="Phone number" aria-label="Phone number" autoFocus />
            <input className="inp" style={{ marginTop: 10 }} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" placeholder="Password" aria-label="Password" />
            <button className="btn pri" style={{ width: '100%', marginTop: 12, height: 50 }} disabled={busy}>{busy ? 'One moment…' : 'Continue'}</button>
          </form>
        </>
      )}
      <p className="err" aria-live="polite">{err}</p>
    </main>
  );
}

export default function Page() {
  return <Suspense><Login /></Suspense>;
}
