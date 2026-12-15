'use client';
import { useState } from 'react';
import { planRate, type PlanT } from '@/lib/plans';

function lengthText(p: PlanT) {
  const d = p.days ?? 0;
  if (d === 1) return '24 hours';
  if (d >= 60 && d % 30 === 0) return `${d / 30} months`;
  return `${d} days`;
}

/** What a plan covers, shown when its card is opened. Only what the card doesn't already say:
 *  the price, the length and the rate are on the card; lessons a day are in the note under the cards. */
function Details({ p }: { p: PlanT }) {
  return (
    <span className="more">
      {p.kind === 'pack' && <span>Use them whenever you like.</span>}
      <span><b>Always free:</b> the library, and re-watching any lesson.</span>
      <span>One payment. It never renews by itself.{p.days === 1 ? ' The 24 hours start the moment you pay.' : ''}</span>
    </span>
  );
}

/** The price cards. The recommended pass is the big silver one. A tap opens a card in place and never starts a payment. */
export function Plans({ plans, selected, onSelect }: { plans: PlanT[]; selected?: string; onSelect?: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={'plans' + (onSelect ? ' pick' : '')} role={onSelect ? 'radiogroup' : undefined} aria-label="Plans">
      {plans.map((p) => {
        const isOpen = onSelect ? selected === p.id : open === p.id;
        const cls = 'plan' + (p.recommended ? ' rec' : '') + (selected === p.id ? ' sel' : '') + (isOpen ? ' open' : '');
        const head = p.kind === 'pack' ? `${p.lessons} new lesson${p.lessons === 1 ? '' : 's'}` : lengthText(p);
        const body = (
          <>
            {p.recommended && <span className="tag">Recommended</span>}
            <span className="nm"><span>{p.name}{p.label && <small className="sub">{p.label}</small>}</span>{onSelect && <span className="r" aria-hidden="true" />}</span>
            <span className="pr">GH₵ {p.ghs}</span>
            <span className="ln">{head}</span>
            <span className="rt">{planRate(p)}</span>
            {isOpen && <Details p={p} />}
          </>
        );
        return onSelect
          ? <button key={p.id} type="button" role="radio" aria-checked={selected === p.id} className={cls} onClick={() => onSelect(p.id)}>{body}</button>
          : <div key={p.id} className={cls} role="button" tabIndex={0} aria-expanded={isOpen}
              onClick={() => setOpen(isOpen ? null : p.id)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(isOpen ? null : p.id); } }}>{body}</div>;
      })}
    </div>
  );
}
