'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';

const NETS = [{ id: 'mtn', label: 'MTN MoMo' }, { id: 'telecel', label: 'Telecel' }, { id: 'at', label: 'AT Money' }];

function Credits() {
  const { config, me, refreshMe } = useApp();
  const router = useRouter();
  const wall = useSearchParams().get('wall') === '1';
  const [pack, setPack] = useState(1);
  const [net, setNet] = useState(NETS[0]);
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<{ text: string; dots?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [otpRef, setOtpRef] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const poll = useRef<number>(0);
  useEffect(() => () => clearInterval(poll.current), []);
  useEffect(() => { if (me?.phone && !phone) setPhone(me.phone.replace(/^\+?233/, '0')); }, [me, phone]);
  useEffect(() => { if (config?.packs?.length && pack >= config.packs.length) setPack(config.packs.length - 1); }, [config, pack]);

  const packs = config?.packs || [];
  const p = packs[pack];
  const free = me?.freeLessons ?? 0, credits = me?.credits ?? 0;
  const bal = me?.local ? 'Unlimited (local mode)' : me?.unlimited ? 'Unlimited' : (free ? `${free} free lesson${free > 1 ? 's' : ''}` : 'No free lessons') + (credits ? ` · ${credits} credits` : '');

  function watch(reference: string) {
    const t0 = Date.now();
    clearInterval(poll.current);
    poll.current = window.setInterval(async () => {
      const r = await fetch('/api/pay/status?ref=' + encodeURIComponent(reference)).then((x) => x.json()).catch(() => null);
      if (!r) return;
      if (r.status === 'paid') {
        clearInterval(poll.current);
        setBusy(false);
        await refreshMe();
        setStatus({ text: `Paid. ${r.credits} lessons added. You have ${r.balance} credits.` });
      } else if (r.status === 'failed' || Date.now() - t0 > 240_000) {
        clearInterval(poll.current);
        setBusy(false);
        setStatus({ text: 'The payment was not approved. Nothing was charged.' });
      }
    }, 3000);
  }

  async function pay() {
    if (!config?.payments) { setStatus({ text: "Payments aren't set up yet." }); return; }
    if (!me?.signedIn) { router.push('/login?next=/credits'); return; }
    if (phone.replace(/\D/g, '').length < 9) { setStatus({ text: 'Enter the MoMo number that will approve the payment.' }); return; }
    setBusy(true);
    setOtpRef(null);
    setStatus({ text: `Sending a payment prompt to ${phone}`, dots: true });
    const r = await fetch('/api/pay/charge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ pack, provider: net.id, phone }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setBusy(false); setStatus({ text: j.error || 'The payment could not start.' }); return; }
    if (j.status === 'send_otp') {
      setOtpRef(j.reference);
      setStatus({ text: j.display || 'Enter the code sent to your phone.' });
      return;
    }
    setStatus({ text: j.display || `Check your phone. Enter your ${net.label} PIN to approve GH₵ ${p.ghs}.`, dots: true });
    watch(j.reference);
  }

  async function sendOtp() {
    if (!otpRef) return;
    setStatus({ text: 'Checking the code', dots: true });
    const r = await fetch('/api/pay/otp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reference: otpRef, otp }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setStatus({ text: j.error || 'That code was not accepted.' }); return; }
    setOtpRef(null);
    setStatus({ text: j.display || `Check your phone. Enter your ${net.label} PIN to approve GH₵ ${p.ghs}.`, dots: true });
    watch(otpRef);
  }

  return (
    <main className="screen page" aria-label="Credits">
      <Menu />
      <div className="bar"><b>Credits</b></div>
      {wall && <p className="wall">You&rsquo;ve used your free lessons. Library lessons stay free to watch.</p>}
      <div className="sp">
        <h4>Your balance</h4>
        <div className="bal">{me ? bal : '…'}</div>
        {!me?.unlimited && !me?.local && <>
        <h4>Pick a pack</h4>
        {packs.map((k, i) => (
          <button key={i} className={'pack' + (i === pack ? ' sel' : '')} onClick={() => setPack(i)} aria-pressed={i === pack}>
            <span className="r" /><span className="t">{k.credits} lessons{k.badge && <span className="badge">{k.badge}</span>}</span><span className="p">GH₵ {k.ghs}</span>
          </button>
        ))}
        <div className="seg" role="radiogroup" aria-label="Network">
          {NETS.map((n) => <button key={n.id} role="radio" aria-checked={n.id === net.id} className={n.id === net.id ? 'sel' : ''} onClick={() => setNet(n)}>{n.label}</button>)}
        </div>
        <label className="field"><input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="MoMo number" aria-label="MoMo number" /></label>
        {otpRef ? (
          <>
            <label className="field"><input value={otp} onChange={(e) => setOtp(e.target.value)} inputMode="numeric" autoComplete="one-time-code" placeholder="Code from SMS" aria-label="Code from SMS" /></label>
            <button className="btn blk paybtn" onClick={sendOtp} disabled={otp.length < 4}>Confirm</button>
          </>
        ) : (
          <button className="btn blk paybtn" onClick={pay} disabled={busy || !p}>{p ? `Pay GH₵ ${p.ghs}` : 'Pay'}</button>
        )}
        <div className="payst" aria-live="polite">{status?.text}{status?.dots && <> <span className="dots"><i /><i /><i /></span></>}</div>
        </>}
      </div>
    </main>
  );
}

export default function Page() {
  return <Suspense><Credits /></Suspense>;
}
