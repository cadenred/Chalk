'use client';
import { useState } from 'react';
import { planRate, type PlanT } from '@/lib/plans';
import { useApp } from '@/lib/client/app';

function lengthText(p: PlanT) {
  const d = p.days ?? 0;
  if (d === 1) return '24 hours from the moment you pay';
  if (d >= 60 && d % 30 === 0) return `${d / 30} months from the day you pay`;
  return `${d} days from the day you pay`;
}

/** What a plan covers, shown when its card is opened. Numbers come from the plan config, never hard-coded. */
function Details({ p, cap }: { p: PlanT; cap: number }) {
  return (
    <span className="more">
      {p.kind === 'pack'
        ? <span><b>{p.lessons} new lessons</b>, to use whenever you like.</span>
        : <>
            <span><b>Up to {cap} new lesson{cap === 1 ? '' : 's'} a day</b> while it lasts.</span>
            <span><b>Lasts:</b> {lengthText(p)}.</span>
          </>}
      <span><b>Always free:</b> the library, and re-watching any lesson.</span>
      <span>One payment. It never renews by itself. {planRate(p)}.</span>
    </span>
  );
}

/** The price cards. The recommended pass is the big silver one. A tap opens a card in place and never starts a payment. */
export function Plans({ plans, selected, onSelect }: { plans: PlanT[]; selected?: string; onSelect?: (id: string) => void }) {
  const cap = useApp().config?.fairUseDay ?? 10;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className={'plans' + (onSelect ? ' pick' : '')} role={onSelect ? 'radiogroup' : undefined} aria-label="Plans">
      {plans.map((p) => {
        const isOpen = onSelect ? selected === p.id : open === p.id;
        const cls = 'plan' + (p.recommended ? ' rec' : '') + (selected === p.id ? ' sel' : '') + (isOpen ? ' open' : '');
        const head = p.kind === 'pack' ? `${p.lessons} new lessons` : `Up to ${cap} new lesson${cap === 1 ? '' : 's'} a day`;
        const body = (
          <>
            {p.recommended && <span className="tag">Recommended</span>}
            <span className="nm">{p.name}{onSelect && <span className="r" aria-hidden="true" />}</span>
            <span className="pr">GH₵ {p.ghs}</span>
            <span className="ln">{head}</span>
            <span className="rt">{p.kind === 'pack' ? planRate(p) : lengthText(p).replace(' from the day you pay', '').replace(' from the moment you pay', '')}</span>
            {isOpen && <Details p={p} cap={cap} />}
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
