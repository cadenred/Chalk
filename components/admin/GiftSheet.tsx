'use client';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/client/app';

interface PassOpt { id: string; name: string; days: number }

/** Owner: give someone a pass, by their account or by email. Costs them nothing and stacks onto any pass they have. */
export function GiftSheet({ to, name, onClose, onDone }: { to?: string; name?: string; onClose: () => void; onDone?: () => void }) {
  const { toast } = useApp();
  const [passes, setPasses] = useState<PassOpt[] | null>(null);
  const [plan, setPlan] = useState('');
  const [days, setDays] = useState('3');
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/admin/gift', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      const ps = (j.passes || []) as PassOpt[];
      setPasses(ps);
      setPlan((ps.find((p) => p.days === 1) || ps[ps.length - 1])?.id || 'custom');
    }, () => setPasses([]));
  }, []);
  async function give(e: React.FormEvent) {
    e.preventDefault();
    const who = to || email.trim();
    if (!who) { toast('Type their email.'); return; }
    const n = Math.round(Number(days));
    if (plan === 'custom' && !(n >= 1 && n <= 400)) { toast('Days must be 1 to 400.'); return; }
    setBusy(true);
    const r = await fetch('/api/admin/gift', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ to: who, plan, ...(plan === 'custom' ? { days: n } : {}), note: note.trim() || undefined }),
    }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : { error: "You're offline." };
    setBusy(false);
    if (!r?.ok) { toast(j.error || 'Could not give it.'); return; }
    toast(`Given. ${j.name} runs until ${new Date(j.until).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}. They'll see a note next time they open Creide.`);
    onDone?.();
    onClose();
  }
  return (
    <>
      <div className="scrim" onClick={() => !busy && onClose()} />
      <form className="sheet" role="dialog" aria-label="Give a pass" onSubmit={give}>
        <div className="grab" />
        <h3>Give {name ? name.split(' ')[0] : 'someone'} a pass</h3>
        <p className="muted">Free for them, and it adds on to any pass they already have. The daily fair use still applies.</p>
        {!to && <label className="field"><input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Their email" aria-label="Their email" inputMode="email" autoFocus /></label>}
        <div className="seg adm-seg" role="radiogroup" aria-label="Which pass" style={{ flexWrap: 'wrap' }}>
          {(passes || []).map((p) => (
            <button key={p.id} type="button" role="radio" aria-checked={plan === p.id} className={plan === p.id ? 'sel' : ''} onClick={() => setPlan(p.id)}>{p.name}</button>
          ))}
          <button type="button" role="radio" aria-checked={plan === 'custom'} className={plan === 'custom' ? 'sel' : ''} onClick={() => setPlan('custom')}>Custom</button>
        </div>
        {plan === 'custom' && <label className="field"><input value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="Days" aria-label="Days" /></label>}
        <label className="field"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for you (optional, they won't see it)" aria-label="Note" maxLength={300} /></label>
        <div className="row">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn pri" disabled={busy || !passes}>{busy ? 'Giving…' : 'Give pass'}</button>
        </div>
      </form>
    </>
  );
}
