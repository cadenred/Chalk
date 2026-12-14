'use client';
import { useEffect, useRef, useState } from 'react';

/** On a mouse or trackpad: hovering (or keyboard-focusing) any icon button shows its name, like a desktop app. */
export function HoverNames() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  const t = useRef(0);
  useEffect(() => {
    const fine = matchMedia('(hover: hover) and (pointer: fine)');
    const target = (n: EventTarget | null) => (n instanceof Element ? n.closest<HTMLElement>('button[aria-label], a[aria-label], [role="button"][aria-label]') : null);
    const show = (el: HTMLElement, delay: number) => {
      const text = el.getAttribute('aria-label') || '';
      // skip buttons that already show their words
      if (!text || (el.textContent || '').trim().length > 2) return;
      clearTimeout(t.current);
      t.current = window.setTimeout(() => {
        if (!el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 56;
        setTip({ text, x: Math.min(window.innerWidth - 8, Math.max(8, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
      }, delay);
    };
    const hide = () => { clearTimeout(t.current); setTip(null); };
    const over = (e: MouseEvent) => { if (!fine.matches) return; const el = target(e.target); if (el) show(el, 450); else hide(); };
    const focus = (e: FocusEvent) => { const el = target(e.target); if (el && el.matches(':focus-visible')) show(el, 0); };
    document.addEventListener('mouseover', over);
    document.addEventListener('focusin', focus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide);
    window.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('mouseover', over);
      document.removeEventListener('focusin', focus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);
  if (!tip) return null;
  return (
    <div role="tooltip" style={{
      position: 'fixed', left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.below ? '0' : '-100%'})`, zIndex: 1000, pointerEvents: 'none',
      background: 'var(--ink)', color: 'var(--bg, #000)', fontSize: 13, lineHeight: 1.2, padding: '6px 10px', borderRadius: 10, whiteSpace: 'nowrap',
    }}>{tip.text}</div>
  );
}
