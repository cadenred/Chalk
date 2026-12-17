/*
 * Creide lesson format.
 *
 * A lesson is a stream of lines (NDJSON). The same format is used for
 * stored lessons, live generation, and asides (questions, "Simpler", taps).
 * Commands are scene-agnostic: today there is one scene (the board, which can
 * hold images), later a 3D scene can add `scene.figure.*` ops on the same clock.
 */

export type Pt = [number, number];

/** Board is a fixed logical canvas; the SVG scales it to fit. */
export const BOARD_W = 360;
export const BOARD_H = 440;

/* ---------- rendered board elements (what the client draws) ---------- */

interface ElBase {
  /** Stable id. Commands and taps address elements by id. */
  id: string;
  /** Concept group. Taps and circles resolve to a ref; several elements can share one. */
  ref?: string;
  /** Draw this automatically once every listed id has been drawn (circuit wires). */
  auto?: string[];
  /** Already sized for a zoomed-in view (map labels on a world map): text and dots use this scale instead of the camera's. */
  k?: number;
}
export interface PathEl extends ElBase {
  type: 'path';
  d: string;
  dashed?: boolean;
  accent?: boolean;
  /** Seconds to draw the stroke. */
  dur?: number;
  /** Filled shapes (arrow heads, junction dots). */
  fill?: boolean;
  /** A closed outline (country, region, rect, circle): can be shaded with scene.board.shade. */
  closed?: boolean;
  /** Thinner line (rivers, inner details). */
  thin?: boolean;
  /** Something that rides the line as it draws and stays at the end: plane | ship | walk | car | camel | dot. */
  mover?: string;
}
export interface TextEl extends ElBase {
  type: 'text';
  x: number;
  y: number;
  text: string;
  size?: number;
  style?: 'faint' | 'accent' | 'lcd' | 'credit' | 'checked';
  anchor?: 'start' | 'middle' | 'end';
}
export interface MathEl extends ElBase {
  type: 'math';
  x: number;
  y: number;
  w?: number;
  h?: number;
  tex: string;
  size?: number;
}
export interface DotEl extends ElBase {
  type: 'dot';
  x: number;
  y: number;
  /** A capital or main place: drawn as a ringed dot. */
  big?: boolean;
}
export interface ImageRegion {
  /** Region id, also used as its ref. */
  id: string;
  label: string;
  /** Board coordinates. */
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface ImageSource { title?: string; artist?: string; license?: string; site: string; url?: string }

export interface ImageEl extends ElBase {
  type: 'image';
  x: number;
  y: number;
  w: number;
  h: number;
  url: string;
  /** Short credit line, e.g. "Photo: Jane Doe, CC BY-SA 4.0, Wikimedia Commons". */
  credit?: string;
  sourceUrl?: string;
  /** Where the image came from, for the source sheet. */
  source?: ImageSource;
  regions: ImageRegion[];
}
export type BoardEl = PathEl | TextEl | MathEl | DotEl | ImageEl;

/* ---------- commands ---------- */

export type Op =
  | 'scene.board.draw' // {id}  draws an element (or every element whose id starts with `${id}.`)
  | 'scene.board.erase' // {id}
  | 'scene.board.morph' // {id, to}  ease one drawing into a same-shaped one (a vessel squeezed, then wide)
  | 'scene.board.clear'
  | 'scene.board.dim' // {ref}
  | 'scene.board.undim' // {ref}
  | 'scene.board.highlight' // {ref}  hand-drawn ring
  | 'scene.board.note' // {text}  aside note in the side panel
  | 'scene.board.math_note' // {tex}
  | 'scene.board.set_text' // {id, text}
  | 'scene.board.shade' // {ref}  chalk hatching inside a closed outline (a country, region, shape)
  | 'scene.board.unshade' // {ref}
  | 'scene.board.spotlight' // {ref}  darken everything else, so one part stands out (image parts, map regions, anything)
  | 'scene.board.spotlight_off'
  | 'scene.image.label' // {ref, text}  leader line + label for an image region
  | 'scene.pointer.at' // {ref}
  | 'scene.pointer.move' // {x, y}
  | 'scene.pointer.hide'
  | 'scene.pointer.trace' // {ref}  the pointer traces around the outline of something
  | 'camera.focus' // {ref, zoom?}
  | 'camera.reset';

export interface Cmd {
  /** Word index in the segment's `say` where this fires (0 = as it starts). */
  at: number;
  op: Op | string;
  id?: string;
  to?: string;
  ref?: string;
  text?: string;
  tex?: string;
  x?: number;
  y?: number;
  zoom?: number;
}

export interface SegAudio {
  /** URL (stored lessons) or data: URI (asides). */
  src: string;
  /** Seconds at which word N starts, for each N used by a command. */
  marks: Record<string, number>;
  duration?: number;
}

export interface Seg {
  say: string;
  do: Cmd[];
  audio?: SegAudio;
}

export interface OutlineChapter {
  title: string;
  steps: string[];
}
export interface Outline {
  title: string;
  subject: string;
  chapters: OutlineChapter[];
}

export interface Step {
  index: number;
  chapter: number;
  title: string;
  /** Clear the board before this step. */
  clear: boolean;
  /** Side panel placement for asides: y of the panel top. */
  panel?: number;
  elements: BoardEl[];
  segs: Seg[];
  /** Human labels for refs, used for "How did X come up?". */
  refs: Record<string, string>;
  /** Set on the last step of a chapter. */
  recap?: string[];
  /** Pre-written "Simpler" aside (static lessons only). */
  simpler?: Seg[];
}

/* ---------- stream lines ---------- */

export type Line =
  | ({ type: 'outline' } & Outline)
  | { type: 'step'; index: number; chapter: number; title: string; clear: boolean; panel?: number }
  | { type: 'el'; el: BoardEl }
  | { type: 'refs'; refs: Record<string, string> }
  | ({ type: 'seg' } & Seg)
  | { type: 'recap'; items: string[] }
  | { type: 'end' }
  /** What the writer is doing right now, for the waiting bubble: read | plan | first | step | circuit | image | voice */
  | { type: 'stage'; stage: string }
  | { type: 'error'; message: string; code?: string };

export interface LessonMeta {
  id: string;
  slug?: string;
  title: string;
  query: string;
  subject?: string;
  status: 'generating' | 'complete' | 'failed';
  outline: Outline | null;
  stepCount: number;
  durationS?: number;
  createdAt?: string;
  isOwner?: boolean;
  /** Kept out of the public library (sensitive topic, or hidden by the owner). */
  hidden?: boolean;
  /** Why it's hidden: 'personal' is a learner's own copy of a lesson. */
  hiddenReason?: string;
  /** Snapped questions: one chapter per question, each worked and checked. */
  solve?: boolean;
  /** Static demo lessons carry their steps and tap explanations inline. */
  demo?: boolean;
}

/** A pre-written "how did this come up?" answer for demo lessons. */
export interface StaticExplain {
  label: string;
  say: string;
  note: string;
}

export interface ClientConfig {
  build?: string;
  mode: 'full' | 'local';
  tts: boolean;
  stt: boolean;
  ai: boolean;
  payments: boolean;
  supabaseUrl?: string;
  supabaseKey?: string;
  plans: { id: string; kind: 'pass' | 'pack'; name: string; label?: string; ghs: number; days?: number; lessons?: number; recommended?: boolean }[];
  /** WhatsApp help is set up (the number itself stays on the server). */
  help?: boolean;
  /** Most new lessons a pass holder can make per day (CHALK_FAIR_USE_DAY), shown on every pass. */
  fairUseDay?: number;
  /** Questions per lesson (CHALK_ASKS_PER_LESSON); 4x on a pass. */
  asksPerLesson?: number;
  paystackPublicKey?: string;
  /** Free lessons a new account starts with. */
  signupFree?: number;
  /** Guest mode is on: one new lesson per phone per day without signing in. */
  guest?: boolean;
  /** Cloudflare Turnstile site key for the invisible bot check on guest lessons. */
  turnstileKey?: string;
}

export interface Profile {
  id: string;
  phone: string | null;
  freeLessons: number;
  credits: number;
}
