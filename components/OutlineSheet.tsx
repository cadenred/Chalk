'use client';
import { Icon } from './Icon';
import { useEffect, useRef, useState } from 'react';
import type { OutlineRow } from '@/lib/player/player';

const sub = (s: string) => s.split(/_(\w+)/).map((p, i) => (i % 2 ? <sub key={i}>{p}</sub> : p));

/** Outline as a bottom sheet: opens at full height; drag the handle down or fling to close. */
export function OutlineSheet({ open, rows, onClose, onPick, onReport, onRedirect }: { open: boolean; rows: OutlineRow[]; onClose: () => void; onPick: (i: number) => void; onReport?: () => void; onRedirect?: () => void }) {
  const el = useRef<HTMLDivElement>(null);
  const [y, setY] = useState<number | null>(null); // null = closed
  const [anim, setAnim] = useState(true);
  const drag = useRef<{ y0: number; s: number; ly: number; lt: number; v: number } | null>(null);

  useEffect(() => {
    if (open) {
      const h = el.current?.offsetHeight || 600;
      setAnim(false);
      setY(h);
      requestAnimationFrame(() => requestAnimationFrame(() => { setAnim(true); setY(0); }));
      setTimeout(() => el.current?.querySelector('.ol-st.cur')?.scrollIntoView({ block: 'center' }), 50);
    } else if (y !== null) {
      setAnim(true);
      setY((el.current?.offsetHeight || 600) + 20);
      const t = setTimeout(() => setY(null), 280);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const down = (e: React.PointerEvent) => {
    drag.current = { y0: e.clientY, s: y || 0, ly: e.clientY, lt: performance.now(), v: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setAnim(false);
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const now = performance.now();
    d.v = (e.clientY - d.ly) / Math.max(1, now - d.lt);
    d.ly = e.clientY;
    d.lt = now;
    setY(Math.max(-20, d.s + e.clientY - d.y0));
  };
  const up = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setAnim(true);
    const h = el.current?.offsetHeight || 600;
    if (d.v > 0.5 || (y || 0) > h * 0.33) onClose();
    else setY(0);
  };

  if (y === null && !open) return null;
  let ch = -1;
  return (
    <>
      <div className="scrim" style={{ opacity: open ? 1 : 0, transition: 'opacity .25s' }} onClick={onClose} />
      <div ref={el} className="sheet drag" role="dialog" aria-label="Outline"
        style={{ transform: `translateY(${y ?? 2000}px)`, transition: anim ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none' }}>
        <div className="handle" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <div className="grab" />
          <h3>Outline</h3>
        </div>
        <div className="ol-list">
          {rows.map((r) => {
            const head = r.chapter !== ch ? (ch = r.chapter, <div key={'c' + r.chapter} className="ol-ch">{r.chapter + 1}. {r.chapterTitle}</div>) : null;
            const lbl = r.state === 'cur' ? 'Playing' : r.state === 'done' ? 'Done' : r.state === 'ready' ? (r.secs ? `Ready · ${r.secs}s` : 'Ready') : 'Writing…';
            return [
              head,
              <button key={r.idx} className={'ol-st' + (r.state === 'cur' ? ' cur' : '')} onClick={() => onPick(r.idx)}>
                <span className={'ol-ic ' + r.state} />
                <span className="t">{sub(r.title)}</span>
                <span className="s">{lbl}</span>
              </button>,
            ];
          })}
          {onRedirect && (
            <button className="ol-st" onClick={onRedirect} style={{ marginTop: 10 }}>
              <span style={{ width: 22, height: 22, flex: 'none', display: 'grid', placeItems: 'center', color: 'var(--dim)' }}><Icon name="replay" /></span>
              <span className="t">Teach it differently</span>
              <span className="s" />
            </button>
          )}
          {onReport && (
            <button className="ol-st" onClick={onReport} style={{ marginTop: 10 }}>
              <span style={{ width: 22, height: 22, flex: 'none', display: 'grid', placeItems: 'center', color: 'var(--dim)' }}><Icon name="flag" /></span>
              <span className="t">Report a problem</span>
              <span className="s" />
            </button>
          )}
        </div>
      </div>
    </>
  );
}
