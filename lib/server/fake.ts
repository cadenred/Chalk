import 'server-only';
/* CHALK_FAKE_AI=1: a canned lesson streamed like the real model, so the whole
 * pipeline (streaming, layout, voice, storage, player) can be tested with no API key. */

import { RECORDED } from './fake-lessons';

const L = (o: unknown) => JSON.stringify(o) + '\n';

function lines(query: string, idx: number): string {
  const rec = RECORDED.find((r) => r.match.test(query));
  if (rec) return (rec.steps[idx] ?? rec.steps[rec.steps.length - 1]).map(L).join('');
  const title = 'Ohm\'s law';
  if (idx === 0) {
    return [
      L({ type: 'outline', title, subject: 'Electronics', chapters: [{ title: 'The rule', steps: ['Push, flow, resistance', 'A real circuit'] }, { title: 'Seeing it', steps: ['The straight line'] }] }),
      L({ type: 'step', index: 0, chapter: 0, title: 'Push, flow, resistance', clear: true }),
      L({ type: 'el', shape: 'text', id: 'h', ref: 'law', x: 22, y: 64, text: 'V = I × R', size: 36 }),
      L({ type: 'el', shape: 'rect', id: 'pipe', ref: 'pipe', x: 40, y: 110, w: 280, h: 60 }),
      L({ type: 'el', shape: 'arrow', id: 'flow', ref: 'current', from: [70, 140], to: [170, 140] }),
      L({ type: 'el', shape: 'text', id: 'flowl', ref: 'current', x: 70, y: 200, text: 'current I', size: 22 }),
      L({ type: 'el', shape: 'line', id: 'narrow', ref: 'resistance', points: [[220, 110], [250, 128], [280, 110]] }),
      L({ type: 'el', shape: 'text', id: 'narrowl', ref: 'resistance', x: 200, y: 236, text: 'resistance R', size: 22 }),
      L({ type: 'el', shape: 'math', id: 'm', ref: 'law', x: 16, y: 260, w: 330, h: 48, tex: 'I=\\dfrac{V}{R}' }),
      L({ type: 'seg', say: `You asked about ${query.slice(0, 40)}. Here is the rule in one line.`, do: [{ at: 0, op: 'scene.board.draw', id: 'h' }, { at: 6, op: 'scene.pointer.at', ref: 'law' }] }),
      L({ type: 'seg', say: 'Think of a pipe. Voltage is the push that drives water through it.', do: [{ at: 0, op: 'scene.board.draw', id: 'pipe' }, { at: 6, op: 'scene.pointer.at', ref: 'pipe' }] }),
      L({ type: 'seg', say: 'Current is how much flows past each second.', do: [{ at: 0, op: 'scene.board.draw', id: 'flow' }, { at: 2, op: 'scene.board.draw', id: 'flowl' }] }),
      L({ type: 'seg', say: 'And resistance is a narrow part that holds the flow back.', do: [{ at: 1, op: 'scene.board.draw', id: 'narrow' }, { at: 4, op: 'scene.board.draw', id: 'narrowl' }, { at: 5, op: 'scene.pointer.at', ref: 'resistance' }] }),
      L({ type: 'seg', say: 'So current equals voltage divided by resistance.', do: [{ at: 0, op: 'scene.board.draw', id: 'm' }, { at: 3, op: 'scene.pointer.at', ref: 'law' }] }),
      L({ type: 'refs', refs: { law: "Ohm's law", pipe: 'the pipe', current: 'current', resistance: 'resistance' } }),
      L({ type: 'end' }),
    ].join('');
  }
  if (idx === 1) {
    return [
      L({ type: 'step', index: 1, chapter: 0, title: 'A real circuit', clear: true }),
      L({ type: 'el', shape: 'circuit', id: 'ck', x: 20, y: 60, w: 320, h: 200, netlist: 'V1 a 0 9\nR1 a b 1k\nR2 b 0 2k\nPOUT b' }),
      L({ type: 'el', shape: 'math', id: 'mi', ref: 'calc', x: 16, y: 280, w: 330, h: 48, tex: 'I=\\dfrac{9}{1000+2000}=3\\ \\text{mA}' }),
      L({ type: 'el', shape: 'text', id: 'sim', ref: 'calc', x: 22, y: 350, text: 'sim check: 3.00 mA', size: 14, style: 'faint' }),
      L({ type: 'seg', say: 'Here is a nine volt battery.', do: [{ at: 1, op: 'scene.board.draw', id: 'ck.V1' }] }),
      L({ type: 'seg', say: 'It drives current through R one, one kilohm, then R two, two kilohms.', do: [{ at: 4, op: 'scene.board.draw', id: 'ck.R1' }, { at: 9, op: 'scene.board.draw', id: 'ck.R2' }, { at: 9, op: 'scene.board.draw', id: 'ck.POUT' }] }),
      L({ type: 'seg', say: 'In series they add to three kilohms, so the current is nine over three thousand. Three milliamps.', do: [{ at: 3, op: 'scene.board.draw', id: 'mi' }, { at: 10, op: 'scene.pointer.at', ref: 'calc' }] }),
      L({ type: 'seg', say: 'The simulator agrees.', do: [{ at: 0, op: 'scene.board.draw', id: 'sim' }] }),
      L({ type: 'refs', refs: { calc: 'the current calculation' } }),
      L({ type: 'recap', items: ['Voltage pushes, resistance holds back, current is what flows.', 'In series, resistances add: I equals V over the total R.'] }),
      L({ type: 'end' }),
    ].join('');
  }
  return [
    L({ type: 'step', index: 2, chapter: 1, title: 'The straight line', clear: true }),
    L({ type: 'el', shape: 'plot', id: 'pl', ref: 'line', x: 40, y: 60, w: 280, h: 200, fn: 'x/2', xmin: 0, xmax: 10, ymin: 0, ymax: 5, xlabel: 'V', ylabel: 'I' }),
    L({ type: 'seg', say: 'Plot current against voltage for one resistor and you get a straight line.', do: [{ at: 0, op: 'scene.board.draw', id: 'pl' }, { at: 9, op: 'scene.pointer.at', ref: 'line' }] }),
    L({ type: 'seg', say: 'Double the voltage and the current doubles. The slope is one over R.', do: [{ at: 4, op: 'camera.focus', ref: 'line', zoom: 1.4 }, { at: 10, op: 'camera.reset' }] }),
    L({ type: 'refs', refs: { line: 'the I–V line' } }),
    L({ type: 'recap', items: ['For a resistor, current is proportional to voltage.', 'The slope of the line is one over R.'] }),
    L({ type: 'end' }),
  ].join('');
}

export async function fakeStream(query: string, idx: number, onText: (d: string) => void, signal?: AbortSignal) {
  const text = lines(query, idx);
  // test hooks for the waiting and failure screens (fake mode only)
  const delay = parseInt(process.env.CHALK_FAKE_DELAY_MS || '600', 10);
  await new Promise((r) => setTimeout(r, delay));
  if (process.env.CHALK_FAKE_FAIL_STEP && parseInt(process.env.CHALK_FAKE_FAIL_STEP, 10) === idx + 1) throw new Error('Test failure for step ' + (idx + 1));
  for (let i = 0; i < text.length; i += 48) {
    if (signal?.aborted) return;
    onText(text.slice(i, i + 48));
    await new Promise((r) => setTimeout(r, 18));
  }
}

export function fakeAside(kind: string, label: string): string {
  return [
    L({ type: 'seg', say: kind === 'simpler' ? 'Simpler: think of it as water in a pipe.' : `About ${label}: this is a canned answer, because the AI key isn't set.`, do: [{ at: 0, op: 'scene.board.note', text: 'canned answer (no AI key)' }] }),
    L({ type: 'end' }),
  ].join('');
}
