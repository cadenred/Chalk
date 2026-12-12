'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { useApp } from '@/lib/client/app';

/** Phone number + SMS code (Supabase phone OTP). */
function Login() {
  const { config, supabase, refreshMe } = useApp();
  const router = useRouter();
  const next = useSearchParams().get('next') || '/';
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const e164 = (s: string) => {
    let d = s.replace(/\D/g, '');
    if (d.startsWith('0')) d = '233' + d.slice(1);
    if (d.length === 9) d = '233' + d;
    return d.length >= 11 ? '+' + d : null;
  };

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb) { setErr('Sign-in is not set up on this server yet.'); return; }
    const p = e164(phone);
    if (!p) { setErr('Enter your phone number, e.g. 024 123 4567.'); return; }
    setBusy(true); setErr('');
    const { error } = await sb.auth.signInWithOtp({ phone: p });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setSent(p);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    const sb = supabase();
    if (!sb || !sent) return;
    setBusy(true); setErr('');
    const { error } = await sb.auth.verifyOtp({ phone: sent, token: code.trim(), type: 'sms' });
    setBusy(false);
    if (error) { setErr(error.message); return; }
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
      {!sent ? (
        <form onSubmit={send}>
          <input className="inp" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="Phone number" aria-label="Phone number" autoFocus />
          <button className="btn pri" style={{ width: '100%', marginTop: 12, height: 50 }} disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
        </form>
      ) : (
        <form onSubmit={verify}>
          <p className="muted" style={{ margin: '0 4px 10px' }}>Code sent to {sent}</p>
          <input className="inp" value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" aria-label="Code" autoFocus />
          <button className="btn pri" style={{ width: '100%', marginTop: 12, height: 50 }} disabled={busy || code.trim().length < 6}>{busy ? 'Checking…' : 'Sign in'}</button>
          <button type="button" className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => { setSent(null); setCode(''); }}>Use another number</button>
        </form>
      )}
      <p className="err" aria-live="polite">{err}</p>
    </main>
  );
}

export default function Page() {
  return <Suspense><Login /></Suspense>;
}
