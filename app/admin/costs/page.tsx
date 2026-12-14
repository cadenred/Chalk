'use client';
import { useEffect, useState } from 'react';
import { AdminShell, Loading } from '@/components/admin/AdminShell';
import { CostsView } from '@/components/CostsView';
import { ced, useKept } from '@/lib/client/admin';

interface PayRow { reference: string; user: string; email: string | null; what: string; ghs: number; method: string; status: string; at: string }

/** Every payment, newest first, with revenue on top. Only verified successful payments count. */
function Payments() {
  const [data, setData] = useState<{ payments: PayRow[]; revenue: { today: number; week: number; all: number; paidCount: number } } | null>(null);
  const [err, setErr] = useState('');
  const [only, setOnly] = useState<'all' | 'success' | 'other'>('all');
  useEffect(() => {
    fetch('/api/admin/payments', { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok || j.error) setErr(j.error || 'Could not load payments.'); else setData(j); }).catch(() => setErr('Could not load payments.'));
  }, []);
  if (err) return <p className="err adm-pad">{err}</p>;
  if (!data) return <Loading />;
  const rows = data.payments.filter((p) => only === 'all' || (only === 'success') === (p.status === 'success'));
  return (
    <>
      <div className="nums adm-rev">
        <div><b>{ced(data.revenue.today)}</b><span>today</span></div>
        <div><b>{ced(data.revenue.week)}</b><span>last 7 days</span></div>
        <div><b>{ced(data.revenue.all)}</b><span>all time · {data.revenue.paidCount} paid</span></div>
      </div>
      <div className="seg adm-seg" role="radiogroup" aria-label="Status">
        {(['all', 'success', 'other'] as const).map((k) => (
          <button key={k} role="radio" aria-checked={only === k} className={only === k ? 'sel' : ''} onClick={() => setOnly(k)}>{k === 'all' ? 'All' : k === 'success' ? 'Successful' : 'Failed or pending'}</button>
        ))}
      </div>
      <ul className="adm-list">
        {rows.length ? rows.map((p) => (
          <li key={p.reference} className="adm-pay">
            <span className="adm-main"><b>{p.user}</b><span>{p.what} · {p.method}</span><span>{new Date(p.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {p.reference}</span></span>
            <span className="adm-side"><b>{ced(p.ghs)}</b><span className={p.status === 'success' ? 'adm-paid' : ''}>{p.status}</span></span>
          </li>
        )) : <li className="muted adm-pad">No payments yet.</li>}
      </ul>
    </>
  );
}


/** Money: payments and revenue, then what the AI costs. */
export default function AdminMoney() {
  const [tab, setTab] = useKept<'pay' | 'costs'>('money_tab', 'pay');
  return (
    <AdminShell>
      <div className="seg adm-seg" role="tablist">
        <button role="tab" aria-selected={tab === 'pay'} className={tab === 'pay' ? 'sel' : ''} onClick={() => setTab('pay')}>Payments</button>
        <button role="tab" aria-selected={tab === 'costs'} className={tab === 'costs' ? 'sel' : ''} onClick={() => setTab('costs')}>AI costs</button>
      </div>
      {tab === 'pay' ? <Payments /> : <CostsView />}
    </AdminShell>
  );
}
