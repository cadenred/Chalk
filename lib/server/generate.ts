import 'server-only';
import { lessonTags, pickCover } from './meaning';
/* Step generation: Claude writes JSON lines; we normalise shapes (circuits via
 * elkjs, images via Commons + vision), voice each segment with Google TTS, and
 * stream the result to the player while the model is still writing. */
import { createHash } from 'crypto';
import type { BoardEl, Cmd, Line, Outline, Seg, Step } from '../types';
import { BOARD_H, BOARD_W } from '../types';
import { shapeToElements, type ShapeSpec } from '../board/shapes';
import { layoutText, specBox, lineBoxes, type Box } from '../board/layout';
import { layoutCircuit } from '../circuit/layout';
import { simulate } from '../circuit/sim';
import { JsonObjects, streamWithTools, type ToolDef } from './ai';
import { backupOn, env } from './env';
import { als } from './usage-scope';
import { resolveImage } from './images';
import { Catalog } from './pointer';
import { buildMap } from './maps';
import { LESSON_SYSTEM, nextStepPrompt, outlineAndFirstStepPrompt, solveNote } from './prompts';
import { isSolve, plainQuery, solveQuestions } from '../solve';
import { store, slugify, type LessonRow } from './store';
import { voiceSeg } from './voice';
import { fakeStream } from './fake';

const OPS = new Set([
  'scene.board.draw', 'scene.board.morph', 'scene.board.erase', 'scene.board.clear', 'scene.board.dim', 'scene.board.undim', 'scene.board.highlight',
  'scene.board.note', 'scene.board.math_note', 'scene.board.set_text', 'scene.image.label', 'scene.image.show',
  'scene.board.shade', 'scene.board.unshade', 'scene.board.spotlight', 'scene.board.spotlight_off',
  'scene.pointer.at', 'scene.pointer.move', 'scene.pointer.hide', 'scene.pointer.trace', 'camera.focus', 'camera.reset',
]);
const ALIAS: Record<string, string> = {
  draw: 'scene.board.draw', write: 'scene.board.draw', erase: 'scene.board.erase', clear: 'scene.board.clear', dim: 'scene.board.dim',
  undim: 'scene.board.undim', highlight: 'scene.board.highlight', ring: 'scene.board.highlight', note: 'scene.board.note',
  math_note: 'scene.board.math_note', set_text: 'scene.board.set_text', label: 'scene.image.label', point: 'scene.pointer.at',
  pointer: 'scene.pointer.at', point_at: 'scene.pointer.at', move: 'scene.pointer.move', hide_pointer: 'scene.pointer.hide',
  focus: 'camera.focus', zoom: 'camera.focus', reset: 'camera.reset',
  shade: 'scene.board.shade', unshade: 'scene.board.unshade', fill: 'scene.board.shade', spotlight: 'scene.board.spotlight', spotlight_off: 'scene.board.spotlight_off',
  morph: 'scene.board.morph', transform: 'scene.board.morph', change: 'scene.board.morph',
  trace: 'scene.pointer.trace', 'scene.image.spotlight': 'scene.board.spotlight', 'scene.image.zoom': 'camera.focus', 'camera.zoom': 'camera.focus',
  'scene.image.point': 'scene.pointer.at', 'scene.image.highlight': 'scene.board.highlight', 'scene.board.label': 'scene.image.label',
};

export function cleanSeg(raw: Record<string, unknown>): Seg | null {
  const say = typeof raw.say === 'string' ? raw.say.replace(/\s+/g, ' ').trim() : '';
  if (!say) return null;
  const n = say.split(' ').length;
  const cmds: Cmd[] = [];
  for (const c of Array.isArray(raw.do) ? raw.do : []) {
    if (!c || typeof c !== 'object') continue;
    const o = c as Record<string, unknown>;
    let op = String(o.op ?? '');
    op = ALIAS[op] ?? op;
    if (!OPS.has(op)) continue;
    const at = Math.max(0, Math.min(n - 1, Math.round(Number(o.at) || 0)));
    const cmd: Cmd = { at, op };
    for (const k of ['id', 'to', 'ref', 'text', 'tex'] as const) if (typeof o[k] === 'string') cmd[k] = o[k] as string;
    for (const k of ['x', 'y', 'zoom'] as const) if (typeof o[k] === 'number') cmd[k] = o[k] as number;
    cmds.push(cmd);
  }
  return { say, do: cmds };
}

const SOLVE_TOOL: ToolDef = {
  tool: {
    name: 'solve_circuit',
    description: 'DC circuit simulator (modified nodal analysis). Returns node voltages, and each component\'s voltage (node1 minus node2), current (node1 to node2 through it) and power. Optionally the Thevenin equivalent between two nodes. Use it to check every circuit number before saying it.',
    input_schema: {
      type: 'object',
      properties: {
        netlist: { type: 'string', description: 'SPICE-style netlist, same format as the circuit shape. C is open and L is a wire in DC.' },
        thevenin: { type: 'object', properties: { a: { type: 'string' }, b: { type: 'string' } }, required: ['a', 'b'], description: 'Terminals to compute V_th, R_th and I_sc between.' },
        remove: { type: 'array', items: { type: 'string' }, description: 'Component names to leave out, e.g. the load when finding V_th.' },
      },
      required: ['netlist'],
    },
  },
  run: (input) => simulate(String(input.netlist ?? ''), {
    thevenin: input.thevenin as { a: string; b: string } | undefined,
    remove: Array.isArray(input.remove) ? (input.remove as string[]) : undefined,
  }),
};

function validOutline(o: Record<string, unknown>): Outline | null {
  const chapters = Array.isArray(o.chapters) ? o.chapters : [];
  const ch = chapters
    .map((c) => ({ title: String((c as Record<string, unknown>).title ?? '').slice(0, 60), steps: (Array.isArray((c as Record<string, unknown>).steps) ? ((c as Record<string, unknown>).steps as unknown[]) : []).map((s) => String(s).slice(0, 60)).filter(Boolean).slice(0, 4) }))
    .filter((c) => c.title && c.steps.length)
    .slice(0, 5);
  if (!ch.length || !o.title) return null;
  return { title: String(o.title).slice(0, 80), subject: String(o.subject ?? '').slice(0, 30), chapters: ch };
}

const stepMeta = (ol: Outline) => ol.chapters.flatMap((c, ci) => c.steps.map((t) => ({ chapter: ci, title: t })));

/** What the next step needs to know about earlier ones, compactly.
 *  The last 5 steps go in full; older ones as titles only, plus what from them is still on the board
 *  (since the last clear), so the model can point at it instead of drawing it again. Keeps long lessons cheap. */
export function summarise(steps: Step[], full = 5) {
  if (!steps.length) return '';
  const desc = (e: Step['elements'][number]) => `${e.id}${e.ref ? ` [${e.ref}]` : ''}${e.type === 'text' ? ` "${String(e.text).slice(0, 60)}"` : e.type === 'math' ? ` ${String(e.tex).slice(0, 60)}` : ` (${e.type})`}`;
  const sorted = [...steps].sort((a, b) => a.index - b.index);
  const cut = Math.max(0, sorted.length - full);
  const older = sorted.slice(0, cut);
  const recent = sorted.slice(cut);
  const out: string[] = [];
  if (older.length) {
    out.push('Earlier steps (titles only): ' + older.map((s) => `${s.index} "${s.title}"${s.clear ? ' (cleared the board)' : ''}`).join('; '));
    // What from those older steps is still visible: nothing before the latest clear (in any step) survives.
    let lastClear = -1;
    sorted.forEach((s, i) => { if (s.clear) lastClear = i; });
    const still = older.filter((_, i) => i >= lastClear).flatMap((s) => s.elements.map(desc));
    if (still.length) out.push(`Still on the board from those steps (point at these by id instead of redrawing): ${still.slice(-60).join('; ')}`);
  }
  for (const s of recent) {
    out.push(`Step ${s.index} "${s.title}"${s.clear ? ' (cleared the board)' : ''}\nSaid: ${s.segs.map((g) => g.say).join(' ')}\nDrew: ${s.elements.map(desc).join('; ')}`);
  }
  return out.join('\n\n');
}

class Ordered {
  private chain: Promise<void> = Promise.resolve();
  constructor(private emit: (l: Line) => void) {}
  /** Queue lines (possibly async) so they reach the client in the order the model wrote them. */
  push(p: Promise<Line[]> | Line[]) {
    const pr = Promise.resolve(p).catch((e) => { console.error('[chalk] line', e); return [] as Line[]; });
    this.chain = this.chain.then(async () => { for (const l of await pr) this.emit(l); });
  }
  done() { return this.chain; }
}

export interface GenResult { step: Step; outline: Outline | null; redone?: boolean; kinds?: Record<string, number> }

/** Shapes that actually draw the thing. A fresh step with none of these is only boxes, arrows and words. */
const RICH = new Set(['diagram', 'image', 'map', 'circuit', 'plot', 'bars', 'timeline']);
/** Does this fresh step really draw something? Icons alone, boxes, arrows and words don't count; a hand sketch needs a few strokes; worked maths lines count. */
export function drawsSomething(kinds: Record<string, number>, sketchStrokes: number) {
  if ([...RICH].some((k) => (kinds[k] || 0) > 0)) return true;
  if ((kinds.sketch || 0) > 0 && sketchStrokes >= 3) return true;
  if ((kinds.math || 0) >= 2) return true;
  return false;
}

const REDRAW_NUDGE = `Your last try at this step drew only boxes, arrows and words, which teaches nothing. Start it again and draw the real thing: a diagram kit (heart, head, vessel, lungs, digestive, ear, skin, plant, cell, states_of_matter, supply_demand, water_cycle, earth_layers, fraction, right_triangle, number_line, lens, lever, wave, atom, molecule...), icons arranged into a scene, a sketch of the object, a real photo, a map, a plot or a timeline. Show where it is, then zoom in on the part that changes. Do not output a plain rectangle with a name in it.`;

export async function generateStep(lesson: LessonRow, idx: number, emit: (l: Line) => void, signal?: AbortSignal): Promise<GenResult> {
  const first = await attemptStep(lesson, idx, emit, signal, '', !env.fakeAi);
  if ('step' in first) return first;
  console.warn(`[chalk] step ${idx} came back as boxes only; drawing it again`);
  const second = (await attemptStep({ ...lesson, outline: first.outline ?? lesson.outline }, idx, emit, signal, REDRAW_NUDGE, false)) as GenResult;
  return { ...second, redone: true };
}

async function attemptStep(lesson: LessonRow, idx: number, rawEmit: (l: Line) => void, signal: AbortSignal | undefined, nudge: string, judge: boolean): Promise<GenResult | { redo: true; outline: Outline | null }> {
  // Until we know the step draws something real, hold back its board and speech (not the outline or stage lines).
  let hold = judge, dead = false, redo = false;
  const kinds: Record<string, number> = {};
  let sketchStrokes = 0;
  const rich = () => drawsSomething(kinds, sketchStrokes);
  const buf: Line[] = [];
  const emit = (l: Line) => {
    if (dead) return;
    if (hold && l.type !== 'outline' && l.type !== 'stage' && l.type !== 'step') buf.push(l);
    else rawEmit(l);
  };
  const release = () => { if (!hold) return; hold = false; buf.splice(0).forEach((l) => rawEmit(l)); };
  const ac = new AbortController();
  if (signal) { if (signal.aborted) ac.abort(); else signal.addEventListener('abort', () => ac.abort(), { once: true }); }
  const refSet = new Set<string>();
  const catalog = new Catalog();
  let outline = lesson.outline;
  const step: Step = { index: idx, chapter: 0, title: '', clear: idx === 0, elements: [], segs: [], refs: {} };
  if (outline) {
    const m = stepMeta(outline)[idx];
    if (!m) throw new Error('No such step');
    step.chapter = m.chapter;
    step.title = m.title;
  }
  const ids = new Set<string>();
  const tStart = Date.now();
  const sq = isSolve(lesson.query) ? solveQuestions(lesson.query) : null; // snapped questions: one chapter each, independent of each other
  const prev = idx > 0 ? (await store.allSteps(lesson.id)).filter((s) => s.index < idx && (!sq || s.chapter === step.chapter)) : [];
  const chapterFirst = () => !!sq && (idx === 0 || !outline || stepMeta(outline)[idx - 1]?.chapter !== stepMeta(outline)[idx]?.chapter);
  prev.forEach((s) => s.elements.forEach((e) => ids.add(e.id)));
  const q = new Ordered(emit);
  let segK = 0;
  let ringed = false; // one ring per step
  let failed: string | null = null;
  let ended = false;
  const saveAudio = (k: number, say: string) => (bytes: Buffer) =>
    store.saveAudio(`${lesson.id}/${idx}-${k}-${createHash('sha1').update(say).digest('hex').slice(0, 8)}.mp3`, bytes);

  const onObj = (o: Record<string, unknown>) => {
    if (failed || ended || redo) return;
    switch (o.type) {
      case 'outline': {
        if (outline) return;
        const ol = validOutline(o);
        if (!ol) return;
        outline = ol;
        const m = stepMeta(ol)[idx];
        if (m) { step.chapter = m.chapter; step.title = m.title; }
        const n = stepMeta(ol).length;
        emit({ type: 'stage', stage: 'first' });
        q.push(store.updateLesson(lesson.id, { outline: ol, title: ol.title, subject: ol.subject, step_count: n, slug: `${slugify(ol.title)}-${lesson.id.slice(0, 6)}` }).then(() => [{ type: 'outline', ...ol } as Line]));
        return;
      }
      case 'step': {
        step.clear = idx === 0 ? true : !!o.clear || chapterFirst();
        if (!step.title && typeof o.title === 'string') step.title = o.title;
        q.push([{ type: 'step', index: idx, chapter: step.chapter, title: step.title, clear: step.clear }]);
        return;
      }
      case 'el': {
        const spec = { ...o, type: String(o.shape ?? o.kind ?? ''), id: String(o.id ?? '') } as ShapeSpec;
        if (!spec.id || ids.has(spec.id)) spec.id = `${spec.id || 'e'}_${idx}_${ids.size}`;
        ids.add(spec.id);
        catalog.addSpec(spec as unknown as Record<string, unknown>);
        if (spec.ref) refSet.add(String(spec.ref));
        kinds[spec.type] = (kinds[spec.type] || 0) + 1;
        if (spec.type === 'sketch') sketchStrokes += Array.isArray(spec.paths) ? spec.paths.length : 0;
        if (spec.type === 'circuit' || spec.type === 'image' || spec.type === 'map') emit({ type: 'stage', stage: spec.type });
        q.push(resolveShape(spec, step));
        return;
      }
      case 'seg': {
        const seg = cleanSeg(o);
        if (!seg) return;
        // rings are rare: at most one per step, and and only when it names something
        seg.do = seg.do.filter((c) => {
          if (c.op !== 'scene.board.highlight') return true;
          const t = c.ref || c.id;
          if (!t || ringed) return false;
          ringed = true;
          return true;
        });
        catalog.autopilot(seg); // point at whatever the sentence names
        if (hold) {
          // Judge once the first segment shows what the step points at.
          if (rich() || !step.clear) release();
          else {
            const named = seg.do.map((c) => c.id || c.ref).filter((t): t is string => !!t);
            const known = (t: string) => ids.has(t) || refSet.has(t) || [...ids].some((i) => t.startsWith(i + '.'));
            if (named.length && named.every(known)) { redo = true; dead = true; buf.length = 0; ac.abort(); return; }
          }
        }
        const k = segK++;
        step.segs.push(seg);
        const voiced = voiceSeg(seg, saveAudio(k, seg.say)).then((audio) => {
          if (audio) seg.audio = audio;
          if (k === 0) console.log(`[chalk] timing step ${idx} first-seg-ready=${Date.now() - tStart}ms`);
          return [{ type: 'seg', ...seg } as Line];
        });
        q.push(voiced);
        return;
      }
      case 'refs': {
        if (o.refs && typeof o.refs === 'object') {
          for (const [k, v] of Object.entries(o.refs as Record<string, unknown>)) if (typeof v === 'string') step.refs[k] = v.slice(0, 80);
          q.push([{ type: 'refs', refs: step.refs }]);
        }
        return;
      }
      case 'recap': {
        if (sq) return;
        const items = (Array.isArray(o.items) ? o.items : []).map(String).filter(Boolean).slice(0, 4);
        if (items.length) { step.recap = items; q.push([{ type: 'recap', items }]); }
        return;
      }
      case 'error':
        failed = String(o.message || 'This one can’t be taught here.');
        return;
      case 'end':
        ended = true;
        return;
    }
  };

  const splitter = new JsonObjects(onObj);
  let wrote = false;
  const onText = (d: string) => {
    if (!wrote) { wrote = true; console.log(`[chalk] timing step ${idx} first-text=${Date.now() - tStart}ms`); if (idx === 0 && !outline) emit({ type: 'stage', stage: 'plan' }); }
    splitter.push(d);
  };
  if (env.fakeAi) {
    await fakeStream(lesson.query, idx, onText, ac.signal);
  } else {
    const q0 = sq ? (idx === 0 && !outline ? sq.join('\n\n') : sq[Math.min(step.chapter, sq.length - 1)]) : plainQuery(lesson.query);
    const sn = sq ? `\n\n${solveNote({ count: sq.length, first: chapterFirst(), last: outline ? isChapterEnd(outline, idx) : null })}${idx === 0 && !outline ? `\n- Outline: exactly ${sq.length} chapter${sq.length === 1 ? '' : 's'}, one per question in the order given, each titled "Question <the number after Q in that question\u2019s text>: <a few words on what it asks>", with 3 to 6 steps each. Step 0 is the first step of the first question.` : ''}` : '';
    const base = idx === 0 && !outline
      ? outlineAndFirstStepPrompt(q0) + sn
      : nextStepPrompt(lesson.guide ? `${q0}\n\nWhat the learner asked for along the way (follow it closely for this and every later step):\n${lesson.guide}` : q0, JSON.stringify(outline), idx, step.chapter, step.title, isChapterEnd(outline!, idx), summarise(prev) || '(nothing yet)') + sn;
    const prompt = nudge ? `${base}\n\n${nudge}` : base;
    try {
      await streamWithTools({
        model: env.lessonModel,
        system: LESSON_SYSTEM,
        messages: [{ role: 'user', content: prompt }],
        tools: [SOLVE_TOOL],
        // the first step plans the lesson's drawings, so it gets a little more thought
        effort: idx === 0 && env.lessonEffort === 'low' ? 'medium' : env.lessonEffort,
        maxTokens: 12000,
        onText,
        signal: ac.signal,
        // the redraw goes to the backup AI for pass holders and first lessons; everyone else stays on the main one
        forceBackup: !!nudge && backupOn && !!als.getStore()?.priority,
      });
    } catch (e) {
      if (!redo) throw e;
    }
  }
  if (redo) return { redo: true, outline };
  splitter.flush();
  // never saw anything real drawn (an empty board, or only icons and boxes): write it again instead of sending it
  if (hold && step.clear && !rich() && !failed) { dead = true; buf.length = 0; return { redo: true, outline }; }
  release();
  console.log(`[chalk] timing step ${idx} model-done=${Date.now() - tStart}ms`);
  await q.done();
  release();
  console.log(`[chalk] timing step ${idx} all-sent=${Date.now() - tStart}ms`);
  if (failed) throw new GenError(failed, 'refused');
  if (!step.segs.length) throw new GenError('The lesson step came back empty.', 'empty');
  if (!outline) throw new GenError('The lesson outline was missing.', 'empty');
  // a step line is optional for the model; make sure the client has the metadata
  return { step, outline, kinds };
}

export class GenError extends Error {
  constructor(message: string, public code: string) { super(message); }
}

function isChapterEnd(ol: Outline, idx: number) {
  const m = stepMeta(ol);
  return !m[idx + 1] || m[idx + 1].chapter !== m[idx]?.chapter;
}

const taken = new WeakMap<Step, Box[]>();

async function resolveShape(spec: ShapeSpec, step: Step): Promise<Line[]> {
  const out: Line[] = [];
  const placed = taken.get(step) ?? (taken.set(step, []), taken.get(step)!);
  const sb = specBox(spec as unknown as Record<string, unknown>);
  const add = (els: BoardEl[]) => { for (const e of els) { step.elements.push(e); out.push({ type: 'el', el: e }); } };
  const num = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
  if (spec.type === 'circuit') {
    const box = { x: num(spec.x, 10), y: num(spec.y, 60), w: num(spec.w, BOARD_W - 20), h: num(spec.h, 230) };
    try {
      const lay = await layoutCircuit(spec.id, String(spec.netlist ?? ''), box, spec.labels as Record<string, string> | undefined);
      add(lay.elements);
      Object.assign(step.refs, lay.refs);
      out.push({ type: 'refs', refs: { ...lay.refs } });
    } catch (e) {
      console.error('[chalk] circuit layout', e);
    }
    return out;
  }
  if (spec.type === 'image') {
    // a picture never sits on top of drawings or labels: slide it into free space, or shrink it
    if (sb) {
      const hits = placed.filter((b) => sb.x < b.x + b.w && b.x < sb.x + sb.w && sb.y < b.y + b.h && b.y < sb.y + sb.h);
      if (hits.length) {
        const low = Math.max(...hits.map((b) => b.y + b.h)) + 10, high = Math.min(...hits.map((b) => b.y)) - 10;
        const below = Math.min(sb.h, BOARD_H - 10 - low), above = Math.min(sb.h, high - 24);
        if (below >= 110) { spec.y = low; spec.h = below; Object.assign(sb, { y: low, h: below }); }
        else if (above >= 110) { spec.y = high - above; spec.h = above; Object.assign(sb, { y: high - above, h: above }); }
      }
      placed.push(sb);
    }
    const parts = (Array.isArray(spec.parts) ? spec.parts : []).map((p) => {
      const o = p as Record<string, unknown>;
      return { id: String(o.id ?? ''), label: String(o.label ?? ''), ...(env.fakeAi && Array.isArray(o.box) ? { box: (o.box as unknown[]).map(Number) } : {}) };
    }).filter((p) => p.id && p.label).slice(0, 12);
    const img = await resolveImage({ id: spec.id, ref: spec.ref, query: String(spec.query ?? ''), x: num(spec.x, 20), y: num(spec.y, 40), w: num(spec.w, 320), h: num(spec.h, Math.min(260, BOARD_H - 80)), parts }).catch((e) => { console.error('[chalk] image', e); return null; });
    if (img) {
      add([img]);
      img.regions.forEach((r) => (step.refs[r.id] = r.label));
    } else {
      // Never write failure text on the board. Keep commands that point at this ref harmless:
      // a clean drawn stand-in for a wind turbine, otherwise an empty (invisible) element.
      console.warn(`[chalk] image not found for "${String(spec.query ?? '').slice(0, 60)}" (${spec.id}); drawing a stand-in`);
      const X = num(spec.x, 20), Y = num(spec.y, 40), W = num(spec.w, 320), H = num(spec.h, Math.min(260, BOARD_H - 80));
      if (/turbine|windmill|wind power|wind farm/i.test(String(spec.query ?? ''))) {
        // tower, hub and three blades, 120 degrees apart
        const els = shapeToElements({ type: 'el', shape: 'sketch', id: spec.id, ref: spec.ref ?? spec.id, x: X, y: Y, w: W, h: H, paths: ['M46 98 L48 44 L52 44 L54 98 Z', 'M50 44 L50 6', 'M50 44 L84 64', 'M50 44 L16 64', 'M47 44 A3 3 0 1 0 53 44 A3 3 0 1 0 47 44'] } as unknown as ShapeSpec);
        if (els) add(els); else add([{ type: 'text', id: spec.id, ref: spec.ref, x: X, y: Y, text: ' ', size: 12 }]);
      } else {
        add([{ type: 'text', id: spec.id, ref: spec.ref, x: X, y: Y, text: ' ', size: 12 }]);
      }
    }
    return out;
  }
  if (spec.type === 'map') {
    if (sb) placed.push(sb);
    try {
      const m = await buildMap(spec);
      add(m.elements);
      Object.assign(step.refs, m.refs);
      out.push({ type: 'refs', refs: { ...m.refs } });
    } catch (e) {
      console.error('[chalk] map', e);
    }
    return out;
  }
  let els = shapeToElements(spec);
  // keep text on the board and clear of icons, pictures and other text
  if (els) els = els.flatMap((e) => (e.type === 'text' && (!e.auto || spec.shape === 'icon') ? layoutText(e, placed) : [e]));
  if (els) add(els);
  if (sb) placed.push(sb); // later text keeps clear of it
  placed.push(...lineBoxes(spec as unknown as Record<string, unknown>)); // ...and of lines and arrows
  return out;
}

/** Run generation for a step and keep the lesson row in sync. Called by the step route. */
export async function runStep(lesson: LessonRow, idx: number, emit: (l: Line) => void, signal?: AbortSignal) {
  const { step, outline } = await generateStep(lesson, idx, emit, signal);
  await store.saveStep(lesson.id, idx, step);
  const total = stepMeta(outline!).length;
  if (idx + 1 >= total || isSolve(lesson.query)) {
    const steps = await store.allSteps(lesson.id);
    if (steps.length >= total) {
      const dur = Math.round(steps.reduce((t, s) => t + s.segs.reduce((u, g) => u + g.say.split(' ').length / 2.6 + 0.6, 0), 0));
      await store.updateLesson(lesson.id, { status: 'complete', duration_s: dur, completed_at: new Date().toISOString() });
      // search words and a cover picture for the library (small AI, no embedding allowance used)
      if (!lesson.hidden) {
        const meta = await lessonTags(outline!.title, plainQuery(lesson.query), outline).catch(() => ({ tags: '', photo: '' }));
        const cover = await pickCover(meta.photo).catch(() => ({ cover: null, cover_credit: null }));
        await store.updateLesson(lesson.id, { tags: meta.tags || null, ...cover, cover_at: new Date().toISOString() }).catch(() =>
          store.updateLesson(lesson.id, { tags: meta.tags || null, cover: cover.cover }).catch(() => {})); // before migration 0015
      }
    }
  }
  return step;
}
