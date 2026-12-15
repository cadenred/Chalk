'use client';
import { useState } from 'react';
import { planRate, perDayCap, type PlanT } from '@/lib/plans';

export function lengthText(p: PlanT) {
  const d = p.days ?? 0;
  if (d === 1) return '24 hours';
  if (d >= 60 && d % 30 === 0) return `${d / 30} months`;
  return `${d} days`;
}

/** What a plan covers, shown when its card is opened. */
function Details({ p, cap, onUpgrade }: { p: PlanT; cap?: number; onUpgrade?: (id: string) => void }) {
  return (
    <span className="more">
      {p.kind === 'pack'
        ? <span>Use them whenever you like.</span>
        : <span><b>{perDayCap(cap).replace(/^u/, 'U')}.</b> Library lessons stay free to watch.</span>}
      <span>One payment. It never renews by itself.{p.days === 1 ? ' The 24 hours start the moment you pay.' : ''}</span>
      {onUpgrade && <span className="upbtn" role="button" tabIndex={0}
        onClick={(e) => { e.stopPropagation(); onUpgrade(p.id); }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); onUpgrade(p.id); } }}>Upgrade</span>}
    </span>
  );
}

/** The price cards. The pass name is the main thing; the recommended pass is the big silver one.
 *  A tap opens a card in place. With onUpgrade, the open card has an Upgrade button; nothing is paid here. */
export function Plans({ plans, cap, onUpgrade }: { plans: PlanT[]; cap?: number; onUpgrade?: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="plans" aria-label="Plans">
      {plans.map((p) => {
        const isOpen = open === p.id;
        const cls = 'plan' + (p.recommended ? ' rec' : '') + (isOpen ? ' open' : '');
        const head = p.kind === 'pack' ? `${p.lessons} lesson${p.lessons === 1 ? '' : 's'}` : lengthText(p);
        const toggle = () => setOpen(isOpen ? null : p.id);
        return (
          <div key={p.id} className={cls} role="button" tabIndex={0} aria-expanded={isOpen}
            onClick={toggle}
            onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } }}>
            {p.recommended && <span className="tag">Recommended</span>}
            <span className="nm">{p.name}</span>
            <span className="kind">{p.label ? `${p.label} · ${head}` : head}</span>
            <span className="pr">GH₵ {p.ghs}</span>
            <span className="rt">{planRate(p)}</span>
            {isOpen && <Details p={p} cap={cap} onUpgrade={onUpgrade} />}
          </div>
        );
      })}
    </div>
  );
}
