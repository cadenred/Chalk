import 'server-only';
import { busyLine } from './priority';
import { als } from './usage-scope';
import type { Line, Step } from '../types';

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
export const fail = (status: number, error: string, code?: string) => json({ error, code: code ?? String(status) }, status);

/** NDJSON streaming response. `run` emits lines; thrown errors become an error line. */
export function ndjson(run: (emit: (l: Line) => void, signal: AbortSignal) => Promise<void>, req?: Request, cache?: string) {
  const enc = new TextEncoder();
  const ac = new AbortController();
  req?.signal.addEventListener('abort', () => ac.abort());
  const stream = new ReadableStream({
    async start(ctrl) {
      let open = true;
      const emit = (l: Line) => { if (!open) return; try { ctrl.enqueue(enc.encode(JSON.stringify(l) + '\n')); } catch { open = false; } };
      try {
        await run(emit, ac.signal);
      } catch (e) {
        const code = (e as { code?: string }).code || 'gen';
        console.error('[chalk] stream error', e);
        // Only our own friendly errors (with a code) are shown; anything unexpected stays in the server log.
        const st = (e as { status?: number }).status;
        if ((e as { busy?: boolean }).busy || st === 429 || st === 529) { emit({ type: 'error', ...busyLine(als.getStore()?.priority, !!als.getStore()?.guest && !als.getStore()?.priority) }); open = false; try { ctrl.close(); } catch { /* closed */ } return; }
        emit({ type: 'error', message: e instanceof Error && code !== 'gen' && (e as { code?: string }).code ? e.message.slice(0, 240) : 'Something went wrong writing this. Try again.', code });
      }
      open = false;
      try { ctrl.close(); } catch { /* already closed */ }
    },
    cancel() { ac.abort(); },
  });
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': cache || 'no-store', 'x-accel-buffering': 'no' } });
}

/** Finished library steps never change: let Vercel's CDN serve them, and browsers keep them briefly. */
export const LIBRARY_CACHE = 'public, max-age=300, s-maxage=604800, stale-while-revalidate=2592000';

/** Lines for a stored step, in stream order. */
export function stepLines(step: Step): Line[] {
  const out: Line[] = [{ type: 'step', index: step.index, chapter: step.chapter, title: step.title, clear: step.clear, panel: step.panel }];
  step.elements.forEach((el) => out.push({ type: 'el', el }));
  step.segs.forEach((s) => out.push({ type: 'seg', ...s }));
  out.push({ type: 'refs', refs: step.refs });
  if (step.recap) out.push({ type: 'recap', items: step.recap });
  out.push({ type: 'end' });
  return out;
}

export async function readJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try { return (await req.json()) as T; } catch { return null; }
}

export const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
