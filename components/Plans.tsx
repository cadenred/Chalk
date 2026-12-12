'use client';
import { planLength, planRate, type PlanT } from '@/lib/plans';
import { useApp } from '@/lib/client/app';

/** The four price cards. The recommended pass is the big silver one. */
export function Plans({ plans, selected, onSelect }: { plans: PlanT[]; selected?: string; onSelect?: (id: string) => void }) {
  const cap = useApp().config?.fairUseDay ?? 10;
  return (
    <div className={'plans' + (onSelect ? ' pick' : '')} role={onSelect ? 'radiogroup' : undefined} aria-label="Plans">
      {plans.map((p) => {
        const cls = 'plan' + (p.recommended ? ' rec' : '') + (selected === p.id ? ' sel' : '');
        const body = (
          <>
            {p.recommended && <span className="tag">Recommended</span>}
            <span className="nm">{p.name}{onSelect && <span className="r" aria-hidden="true" />}</span>
            <span className="pr">GH₵ {p.ghs}</span>
            <span className="ln">{planLength(p, cap)}</span>
            <span className="rt">{planRate(p)}</span>
          </>
        );
        return onSelect
          ? <button key={p.id} type="button" role="radio" aria-checked={selected === p.id} className={cls} onClick={() => onSelect(p.id)}>{body}</button>
          : <div key={p.id} className={cls}>{body}</div>;
      })}
    </div>
  );
}
