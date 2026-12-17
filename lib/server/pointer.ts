/* Pointer autopilot: every sentence should land on the thing it names.
 * The model often forgets to point. So we keep a catalogue of the named things drawn so far (diagram parts,
 * photo parts, map places, timeline events, bars, anything with a ref label) and, for each spoken segment,
 * add the missing draw / pointer / label commands at the word that names the thing. */
import type { Cmd, Seg } from '../types';
import { diagramParts } from '../board/diagrams';

export interface Target {
  id: string;
  /** Phrases that name it, lowercase. */
  names: string[];
  /** Photo parts are always there once the photo is; the rest must be drawn first. */
  kind: 'image' | 'drawn' | 'ref';
  label?: string;
}

const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'in', 'on', 'to', 'is', 'it', 'its', 'this', 'that', 'my', 'your']);
const words = (t: string) => t.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/-/g, ' ').split(/\s+/).filter(Boolean);
const stem = (w: string) => (w.length > 4 ? w.replace(/(es|s)$/, '') : w);

/** "residual limb (stump)" -> ["residual limb", "stump"]; "radial artery" also answers to "radial". */
function phrases(label: string, extra: string[] = []): string[] {
  const out = new Set<string>();
  const add = (t: string) => { const w = words(t).filter((x) => !STOP.has(x)); if (w.length) out.add(w.join(' ')); };
  const paren = label.match(/\(([^)]+)\)/);
  add(label.replace(/\s*\([^)]*\)/g, ''));
  if (paren) add(paren[1]);
  extra.forEach(add);
  return [...out].filter((p) => p.length >= 3 || (p.length >= 2 && /\d/.test(p)));
}

export class Catalog {
  targets: Target[] = [];
  private drawn = new Set<string>();
  private labelled = new Set<string>();
  private pointed = new Set<string>();

  add(t: Target) { if (t.names.length && !this.targets.some((x) => x.id === t.id)) this.targets.push(t); }

  /** Register an element the model just defined, from its spec. */
  addSpec(spec: Record<string, unknown>) {
    const id = String(spec.id ?? '');
    const type = String(spec.type ?? spec.shape ?? '');
    if (!id) return;
    if (type === 'diagram') {
      for (const p of diagramParts(spec)) this.add({ id: `${id}.${p.name}`, names: phrases(p.label, [p.name.replace(/_/g, ' ')]), kind: 'drawn', label: p.label.replace(/\s*\([^)]*\)/, '') });
    } else if (type === 'image') {
      this.markDrawn(id);
      for (const p of Array.isArray(spec.parts) ? (spec.parts as Record<string, unknown>[]) : []) {
        const pid = String(p?.id ?? ''), label = String(p?.label ?? '');
        if (pid && label) this.add({ id: pid, names: phrases(label), kind: 'image', label });
      }
    } else if (type === 'timeline') {
      for (const e of Array.isArray(spec.events) ? (spec.events as Record<string, unknown>[]) : []) if (e?.id && e?.label) this.add({ id: `${id}.${e.id}`, names: phrases(String(e.label), [String(e.year ?? '')]), kind: 'drawn' });
    } else if (type === 'bars') {
      for (const e of Array.isArray(spec.items) ? (spec.items as Record<string, unknown>[]) : []) if (e?.id && e?.label) this.add({ id: `${id}.${e.id}`, names: phrases(String(e.label)), kind: 'drawn' });
    } else if (type === 'map') {
      for (const m of Array.isArray(spec.marks) ? (spec.marks as Record<string, unknown>[]) : []) if (m?.id && m?.label) this.add({ id: `${id}.${m.id}`, names: phrases(String(m.label)), kind: 'drawn' });
      for (const pl of Array.isArray(spec.places) ? (spec.places as unknown[]) : []) {
        const name = String(pl); this.add({ id: `${id}.p.${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`, names: phrases(name), kind: 'drawn' });
      }
    } else if (spec.ref && (type === 'text' || type === 'label') && typeof spec.text === 'string') {
      this.add({ id, names: phrases(String(spec.text)), kind: 'drawn' });
    }
  }

  /** Names from the refs line / board snapshot (asides). */
  addRefs(refs: Record<string, string>) {
    for (const [ref, label] of Object.entries(refs)) this.add({ id: ref, names: phrases(String(label)), kind: 'ref', label: String(label) });
  }

  private markDrawn(id: string) { this.drawn.add(id); }
  private isDrawn(id: string) { for (const d of this.drawn) if (id === d || id.startsWith(d + '.')) return true; return false; }

  /** Track what the model's own commands already did. */
  note(cmds: Cmd[]) {
    for (const c of cmds) {
      const t = c.id || c.ref;
      if (!t) continue;
      if (c.op === 'scene.board.draw') this.markDrawn(t);
      if (c.op === 'scene.image.label') this.labelled.add(t);
      if (c.op === 'scene.pointer.at' || c.op === 'scene.pointer.trace') this.pointed.add(t);
    }
  }

  /** Make every segment land on what it names. Mutates the segment. */
  autopilot(seg: Seg, opts: { draw?: boolean; highlight?: boolean } = {}) {
    const w = seg.say.split(' ');
    const norm = w.map((x) => stem(words(x).join('')));
    const found: { at: number; t: Target; len: number }[] = [];
    for (const t of this.targets) {
      let best: { at: number; len: number } | null = null;
      for (const name of t.names) {
        const nw = words(name).map(stem);
        if (!nw.length) continue;
        for (let i = 0; i + nw.length <= norm.length; i++) {
          if (nw.every((x, j) => norm[i + j] === x) && (!best || nw.length > best.len)) { best = { at: i, len: nw.length }; break; }
        }
      }
      if (best) found.push({ at: best.at, t, len: best.len });
    }
    // longest names win where two overlap ("deep brachial artery" over "brachial artery")
    found.sort((a, b) => a.at - b.at || b.len - a.len);
    const used: { at: number; len: number }[] = [];
    const picked = found.filter((f) => {
      if (used.some((u) => f.at < u.at + u.len && u.at < f.at + f.len)) return false;
      used.push(f);
      return true;
    }).slice(0, 5);

    const have = new Set(seg.do.filter((c) => /pointer\.(at|trace)|board\.(shade|spotlight)$|image\.label|camera\.focus/.test(String(c.op))).map((c) => c.id || c.ref));
    const add: Cmd[] = [];
    let lastAt = -9;
    for (const p of picked) {
      const id = p.t.id;
      if (have.has(id)) continue;
      // the model may have drawn it already in an earlier segment, or is drawing it in this one
      const drawnHere = seg.do.some((c) => c.op === 'scene.board.draw' && (c.id === id || id.startsWith(`${c.id}.`)));
      if (opts.draw !== false && p.t.kind === 'drawn' && !this.isDrawn(id) && !drawnHere) add.push({ at: p.at, op: 'scene.board.draw', id });
      if (p.at - lastAt >= 2 || add.length === 0) add.push({ at: p.at, op: 'scene.pointer.at', ref: id });
      lastAt = p.at;
      if (opts.highlight && !seg.do.some((c) => c.op === 'scene.board.highlight' && (c.ref || c.id) === id)) add.push({ at: p.at, op: 'scene.board.highlight', ref: id });
      if (p.t.kind === 'image' && !this.labelled.has(id) && p.t.label) { add.push({ at: p.at, op: 'scene.image.label', ref: id, text: p.t.label }); this.labelled.add(id); }
      if (p.t.kind === 'drawn') this.markDrawn(id);
      this.pointed.add(id);
    }
    // nothing named: at least rest the pointer on the main thing this segment draws
    if (!add.length && !have.size) {
      const d = seg.do.find((c) => c.op === 'scene.board.draw' && (c.id || c.ref));
      if (d) add.push({ at: d.at, op: 'scene.pointer.at', ref: (d.id || d.ref)! });
    }
    if (add.length) seg.do = [...seg.do, ...add].sort((a, b) => a.at - b.at);
    this.note(seg.do);
  }
}
