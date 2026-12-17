'use client';
import { OFFLINE_MSG, fetchT, isOffline } from '@/lib/client/net';
import { LearnMore } from '@/components/LearnMore';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';
import { Plans, lengthText } from '@/components/Plans';
import { Icon } from '@/components/Icon';
import { passLeft, perDayCap } from '@/lib/plans';
import { perDay, refillIn } from '@/lib/client/refill';

const NETS = [{ id: 'mtn', label: 'MTN MoMo' }, { id: 'telecel', label: 'Telecel' }, { id: 'at', label: 'AT Money' }];

function Credits() {
  const { config, me, refreshMe } = useApp();
  const router = useRouter();
  const sp = useSearchParams();
  const wall = sp.get('wall') === '1';
  // owner previews: ?pv=plans shows Plans the way a free user sees it, ?pv=pay opens the Pay screen (nothing is charged)
  const pv = me?.unlimited ? sp.get('pv') : null;
  const asOwner = (!!me?.unlimited && !pv) || !!me?.local;
  const [planId, setPlanId] = useState<string | null>(null);
  const [net, setNet] = useState(NETS[0]);
  const [phone, setPhone] = useState('');
  const [status, setStatus] = useState<{ text: string; dots?: boolean } | null>(null);
  const [paying, setPaying] = useState(false); // the separate Pay screen
  const [busy, setBusy] = useState(false);
  const [otpRef, setOtpRef] = useState<string | null>(null);
  const [otp, setOtp] = useState('');
  const poll = useRef<number>(0);
  useEffect(() => () => clearInterval(poll.current), []);
  useEffect(() => { if (me?.phone && !phone) setPhone(me.phone.replace(/^\+?233/, '0')); }, [me, phone]);
  const plans = config?.plans || [];
  useEffect(() => { if (!planId && plans.length) setPlanId((plans.find((x) => x.recommended) || plans[0]).id); }, [plans, planId]);
  const p = plans.find((x) => x.id === planId);
  const free = me?.freeLessons ?? 0, credits = me?.credits ?? 0;
  const lessons = (free ? `${free} free lesson${free > 1 ? 's' : ''} left today` : '') + (free && credits ? ' · ' : '') + (credits ? `${credits} lesson${credits > 1 ? 's' : ''}` : '');
  const nFree = config?.signupFree ?? 2;
  const bal = me?.local ? 'Unlimited (local mode)' : me?.unlimited ? 'Unlimited'
    : me?.pass ? `${me.pass.name}${me.pass.label ? ` (${me.pass.label})` : ''} · ${passLeft(me.pass.until)}`
    : lessons || (nFree > 0 ? `No free lessons left today · more ${refillIn()}` : 'No lessons left');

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
        setStatus({ text: r.passName && r.passUntil
          ? `Paid. Your ${r.passName} runs until ${new Date(r.passUntil).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}.`
          : `Paid. ${r.credits} lessons added.` });
      } else if (r.status === 'failed' || Date.now() - t0 > 240_000) {
        clearInterval(poll.current);
        setBusy(false);
        setStatus({ text: 'The payment was not approved. Nothing was charged.' });
      }
    }, 3000);
  }

  async function pay() {
    if (!p) return;
    if (pv) { setStatus({ text: 'Preview only. Nothing is charged.' }); return; }
    if (!config?.payments) { setStatus({ text: "Payments aren't set up yet." }); return; }
    if (!me?.signedIn) { router.push('/login?next=/credits'); return; }
    if (phone.replace(/\D/g, '').length < 9) { setStatus({ text: 'Enter the MoMo number that will approve the payment.' }); return; }
    setBusy(true);
    setOtpRef(null);
    setStatus({ text: `Sending a payment prompt to ${phone}`, dots: true });
    if (isOffline()) { setBusy(false); setStatus({ text: OFFLINE_MSG }); return; }
    let r: Response;
    try { r = await fetchT('/api/pay/charge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ plan: planId, provider: net.id, phone }) }, 30000); }
    catch (e) { setBusy(false); setStatus({ text: e instanceof Error ? e.message : OFFLINE_MSG }); return; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setBusy(false); setStatus({ text: j.error || 'The payment could not start.' }); return; }
    if (j.status === 'send_otp') {
      setOtpRef(j.reference);
      setStatus({ text: j.display || 'Enter the code sent to your phone.' });
      return;
    }
    setStatus({ text: j.display || `Check your phone. Enter your ${net.label} PIN to approve GH₵ ${p?.ghs ?? ""}.`, dots: true });
    watch(j.reference);
  }

  async function sendOtp() {
    if (!otpRef) return;
    setStatus({ text: 'Checking the code', dots: true });
    let r: Response;
    try { r = await fetchT('/api/pay/otp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ reference: otpRef, otp }) }, 30000); }
    catch (e) { setStatus({ text: e instanceof Error ? e.message : OFFLINE_MSG }); return; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setStatus({ text: j.error || 'That code was not accepted.' }); return; }
    setOtpRef(null);
    setStatus({ text: j.display || `Check your phone. Enter your ${net.label} PIN to approve GH₵ ${p?.ghs ?? ""}.`, dots: true });
    watch(otpRef);
  }

  const cap = config?.fairUseDay;
  const upgrade = (id: string) => {
    if (!me?.signedIn) { router.push('/login?next=/credits'); return; }
    setPlanId(id); setStatus(null); setOtpRef(null); setOtp(''); setPaying(true);
    window.scrollTo(0, 0);
  };
  const closePay = () => { setBusy(false); setPaying(false); setOtpRef(null); setStatus(null); };

  useEffect(() => { if (pv === 'pay' && p && !paying) setPaying(true); }, [pv, p, paying]);
  if (paying && p && !asOwner) {
    const len = p.kind === 'pack' ? `${p.lessons} lesson${p.lessons === 1 ? '' : 's'}` : lengthText(p);
    const paid = !!status && !busy && !otpRef && /^Paid\./.test(status.text);
    return (
      <main className="screen page" aria-label="Pay">
        <button className="round fab" aria-label="Back" onClick={closePay}><Icon name="back" /></button>
        <div className="bar"><b>Pay</b></div>
        <div className="paysum">
          <div className="nm">{p.name}</div>
          <div className="kind">{p.label || len}</div>
          <dl>
            <div><dt>Lasts</dt><dd>{len}</dd></div>
            {p.kind === 'pass' && <div><dt>Lessons</dt><dd>{perDayCap(cap).replace(/^up to/, 'Up to')}</dd></div>}
            <div><dt>Renews</dt><dd>Never</dd></div>
          </dl>
          <div className="tot"><span>You pay</span>GH₵ {p.ghs}</div>
        </div>
        <div className="payform">
          {!paid && <>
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
              <button className="btn blk paybtn" onClick={pay} disabled={busy}>{`Pay GH₵ ${p.ghs}`}</button>
            )}
          </>}
          <div className="payst" aria-live="polite">{status?.text}{status?.dots && <> <span className="dots"><i /><i /><i /></span></>}</div>
          {paid && <button className="btn blk paybtn" onClick={closePay}>Done</button>}
        </div>
        <p style={{ fontSize: 12, color: 'var(--dim)', textAlign: 'center', marginTop: 12 }}>One payment, no renewal. <LearnMore to="payments" text="How paying works" /></p>
      </main>
    );
  }

  return (
    <main className="screen page" aria-label="Plans">
      <Menu />
      <div className="bar"><b>Plans</b></div>
      {wall && <p className="wall">{nFree > 0 ? `You've used today's free lessons. They refill ${refillIn()}.` : 'You’ve used your free lessons.'} A pass gives you {perDayCap(cap)}. <LearnMore to="free-lessons" text="Learn more" /></p>}
      <div className="sp">
        <h4>{me?.pass ? 'Your pass' : 'Your balance'}</h4>
        <div className="bal">{me ? bal : '…'}</div>
      </div>
      <h2 className="sec hdr-i">{asOwner ? 'Plans' : me?.pass ? 'Add more time' : 'Pick a plan'} <LearnMore to="plans" label="About plans and passes" /></h2>
      <Plans plans={plans} cap={cap} onUpgrade={asOwner ? undefined : upgrade} />
      {!asOwner && <p style={{ fontSize: 12, color: 'var(--dim)', textAlign: 'center', marginTop: 16 }}>Passes don&rsquo;t renew. <LearnMore to="payments" text="How paying works" /> · <a href="/refunds" style={{ textDecoration: 'underline' }}>Refunds</a> · <a href="/terms" style={{ textDecoration: 'underline' }}>Terms</a></p>}
    </main>
  );
}

export default function Page() {
  return <Suspense><Credits /></Suspense>;
}
