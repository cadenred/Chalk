import 'server-only';
/* Asides: "Simpler", tap explanations and spoken questions. Short answers from
 * the quick model, voiced and streamed segment by segment. */
import { createHash } from 'crypto';
import type { Line, Seg } from '../types';
import { JsonObjects, streamWithTools } from './ai';
import { env } from './env';
import { fakeAside } from './fake';
import { cleanSeg } from './generate';
import { Catalog } from './pointer';
import { ASIDE_SYSTEM } from './prompts';
import { store } from './store';
import { voiceSeg } from './voice';

export async function generateAside(opts: { refs?: Record<string, string>; kind: string; label?: string; prompt: string; emit: (l: Line) => void; storeAudioUnder?: string; signal?: AbortSignal }): Promise<Seg[]> {
  const segs: Seg[] = [];
  let chain: Promise<void> = Promise.resolve();
  let k = 0;
  const catalog = new Catalog();
  if (opts.refs) catalog.addRefs(opts.refs);
  const onObj = (o: Record<string, unknown>) => {
    if (o.type !== 'seg' || segs.length >= 6) return;
    const seg = cleanSeg(o);
    if (!seg) return;
    catalog.autopilot(seg, { draw: false, highlight: opts.kind === 'ask' }); // point at what the answer names
    segs.push(seg);
    const n = k++;
    const save = opts.storeAudioUnder
      ? (b: Buffer) => store.saveAudio(`${opts.storeAudioUnder}/${n}-${createHash('sha1').update(seg.say).digest('hex').slice(0, 8)}.mp3`, b)
      : undefined;
    const voiced = voiceSeg(seg, save);
    chain = chain.then(async () => {
      const a = await voiced;
      if (a) seg.audio = a;
      opts.emit({ type: 'seg', ...seg });
    });
  };
  const split = new JsonObjects(onObj);
  if (env.fakeAi) {
    split.push(fakeAside(opts.kind, opts.label || ''));
  } else {
    await streamWithTools({ model: env.quickModel, system: ASIDE_SYSTEM, messages: [{ role: 'user', content: opts.prompt }], maxTokens: 3000, effort: 'low', onText: (d) => split.push(d), signal: opts.signal });
  }
  split.flush();
  await chain;
  return segs;
}
