'use client';
import { useEffect, useRef } from 'react';
import { Icon } from './Icon';

/** The listening bar: cancel, a live waveform that follows your voice, and a square to stop and send. */
export function MicBar({ level, onStop, onCancel, className = '' }: { level: () => number; onStop: () => void; onCancel: () => void; className?: string }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const lv = useRef(level);
  lv.current = level;
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = () => { c.width = Math.max(1, Math.round(c.clientWidth * dpr)); c.height = Math.max(1, Math.round(c.clientHeight * dpr)); };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    const color = getComputedStyle(c).color;
    const step = 7 * dpr; // one bar every 7px
    const hist: number[] = [];
    let last = 0, raf = 0;
    const tick = (t: number) => {
      if (t - last > 55) { last = t; hist.push(lv.current()); const max = Math.ceil(c.width / step) + 2; if (hist.length > max) hist.splice(0, hist.length - max); }
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = color;
      const mid = c.height / 2, n = Math.ceil(c.width / step);
      for (let k = 0; k < n; k++) {
        const v = hist[hist.length - 1 - k];        // newest on the right, older drifting left
        const x = c.width - (k + 0.5) * step;
        const h = v == null ? 2 * dpr : Math.max(2 * dpr, v * c.height * 0.9);
        ctx.globalAlpha = v == null ? 0.3 : 1;
        ctx.beginPath();
        ctx.roundRect(x - dpr, mid - h / 2, 2 * dpr, h, dpr);
        ctx.fill();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, []);
  return (
    <div className={'micbar ' + className} role="group" aria-label="Listening">
      <button type="button" className="round" aria-label="Cancel" onClick={onCancel}><Icon name="close" /></button>
      <canvas ref={cv} className="wave" aria-hidden="true" />
      <button type="button" className="round silver" aria-label="Stop and send" onClick={onStop}><span className="stopsq" /></button>
    </div>
  );
}
