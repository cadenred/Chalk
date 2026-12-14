import 'server-only';
/* Lesson storage. Supabase in full mode; a JSON file in local mode so the app
 * runs with no database (handy for trying lessons with just an Anthropic key). */
import { promises as fs } from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import type { Outline, Seg, Step } from '../types';
import { mode } from './env';
import { admin } from './supabase';

export interface LessonRow {
  id: string;
  slug: string | null;
  query: string;
  title: string | null;
  subject: string | null;
  outline: Outline | null;
  status: 'generating' | 'complete' | 'failed';
  step_count: number | null;
  duration_s: number | null;
  created_by: string | null;
  charge?: string | null;
  hidden?: boolean;
  hidden_reason?: string | null;
  error?: string | null;
  ai_first?: boolean;
  guide?: string | null;
  parent_id?: string | null;
  charged_day?: string | null;
  tags?: string | null;
  cover?: string | null;
  cover_credit?: string | null;
  cover_at?: string | null;
  plays: number;
  created_at: string;
}
export interface StepRow { status: 'generating' | 'ready' | 'failed'; data: Step | null; started_at: string }
export interface LibItem { id: string; slug: string | null; title: string; subject: string | null; query: string; step_count: number | null; duration_s: number | null; plays: number; cover?: string | null; cover_credit?: string | null; score?: number }

export type Claim = 'claimed' | 'ready' | 'busy';
const STALE_MS = 150_000;

export interface Store {
  createLesson(query: string, userId: string | null, charge?: string | null): Promise<string>;
  getLesson(id: string): Promise<LessonRow | null>;
  updateLesson(id: string, patch: Partial<Omit<LessonRow, 'id'>> & { embedding?: number[] | null; completed_at?: string }): Promise<void>;
  getStep(id: string, idx: number): Promise<StepRow | null>;
  claimStep(id: string, idx: number): Promise<Claim>;
  saveStep(id: string, idx: number, data: Step): Promise<void>;
  failStep(id: string, idx: number): Promise<void>;
  allSteps(id: string): Promise<Step[]>;
  library(limit: number): Promise<LibItem[]>;
  search(q: string, embedding: number[] | null, limit: number, terms?: string): Promise<LibItem[]>;
  getAside(lessonId: string, step: number, kind: string, key: string): Promise<Seg[] | null>;
  saveAside(lessonId: string, step: number, kind: string, key: string, segs: Seg[]): Promise<void>;
  saveAudio(p: string, bytes: Buffer): Promise<string>;
  addPlay(id: string): Promise<void>;
}

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
export { slugify };

/* ---------------- Supabase ---------------- */
class SupabaseStore implements Store {
  private get db() { return admin(); }
  async createLesson(query: string, userId: string | null, charge?: string | null) {
    const { data, error } = await this.db.from('lessons').insert({ query, created_by: userId, charge: charge ?? null }).select('id').single();
    if (error) throw error;
    return data.id as string;
  }
  async getLesson(id: string) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      const { data } = await this.db.from('lessons').select('*').eq('slug', id).maybeSingle();
      return (data as LessonRow) ?? null;
    }
    const { data } = await this.db.from('lessons').select('*').eq('id', id).maybeSingle();
    return (data as LessonRow) ?? null;
  }
  async updateLesson(id: string, patch: Record<string, unknown>) {
    const p = { ...patch };
    if (Array.isArray(p.embedding)) p.embedding = JSON.stringify(p.embedding);
    const { error } = await this.db.from('lessons').update(p).eq('id', id);
    if (error) throw error;
  }
  async getStep(id: string, idx: number) {
    const { data } = await this.db.from('lesson_steps').select('status,data,started_at').eq('lesson_id', id).eq('idx', idx).maybeSingle();
    return (data as StepRow) ?? null;
  }
  async claimStep(id: string, idx: number): Promise<Claim> {
    const ins = await this.db.from('lesson_steps').insert({ lesson_id: id, idx, status: 'generating' });
    if (!ins.error) return 'claimed';
    const row = await this.getStep(id, idx);
    if (!row) return 'busy';
    if (row.status === 'ready') return 'ready';
    if (row.status === 'failed' || Date.now() - new Date(row.started_at).getTime() > STALE_MS) {
      const { data } = await this.db.from('lesson_steps').update({ status: 'generating', started_at: new Date().toISOString() })
        .eq('lesson_id', id).eq('idx', idx).eq('started_at', row.started_at).select('idx');
      return data && data.length ? 'claimed' : 'busy';
    }
    return 'busy';
  }
  async saveStep(id: string, idx: number, data: Step) {
    const { error } = await this.db.from('lesson_steps').upsert({ lesson_id: id, idx, status: 'ready', data });
    if (error) throw error;
  }
  async failStep(id: string, idx: number) {
    await this.db.from('lesson_steps').update({ status: 'failed' }).eq('lesson_id', id).eq('idx', idx);
  }
  async allSteps(id: string) {
    const { data } = await this.db.from('lesson_steps').select('data').eq('lesson_id', id).eq('status', 'ready').order('idx');
    return (data || []).map((r) => r.data as Step);
  }
  async library(limit: number) {
    const q = (cols = 'id,slug,title,subject,query,step_count,duration_s,plays') => this.db.from('lessons').select(cols)
      .eq('status', 'complete').order('plays', { ascending: false }).order('created_at', { ascending: false }).limit(limit);
    // with the card photo and its credit (migrations 0013 and 0015)
    const r1 = await q('id,slug,title,subject,query,step_count,duration_s,plays,cover,cover_credit').eq('hidden', false);
    if (!r1.error) return (r1.data || []) as unknown as LibItem[];
    const r0 = await q('id,slug,title,subject,query,step_count,duration_s,plays,cover').eq('hidden', false);
    if (!r0.error) return (r0.data || []) as unknown as LibItem[];
    // hidden lessons (sensitive, or hidden in Admin) never show; before migration 0008 there's no column yet
    const r = await q().eq('hidden', false);
    if (!r.error) return (r.data || []) as unknown as LibItem[];
    const { data } = await q();
    return (data || []) as unknown as LibItem[];
  }
  async search(q: string, embedding: number[] | null, limit: number, terms = '') {
    // meaning-aware search (migration 0013); the older one if it isn't there yet
    const r2 = await this.db.rpc('search_lessons2', { q, terms, lim: limit });
    if (!r2.error) return (r2.data || []) as LibItem[];
    const { data, error } = await this.db.rpc('search_lessons', { q, q_embedding: embedding ? JSON.stringify(embedding) : null, lim: limit });
    if (error) throw error;
    return (data || []) as LibItem[];
  }
  async getAside(lessonId: string, step: number, kind: string, key: string) {
    const { data } = await this.db.from('asides').select('data').eq('lesson_id', lessonId).eq('step_idx', step).eq('kind', kind).eq('key', key).maybeSingle();
    return (data?.data as Seg[]) ?? null;
  }
  async saveAside(lessonId: string, step: number, kind: string, key: string, segs: Seg[]) {
    await this.db.from('asides').upsert({ lesson_id: lessonId, step_idx: step, kind, key, data: segs });
  }
  async saveAudio(p: string, bytes: Buffer) {
    const { error } = await this.db.storage.from('lesson-audio').upload(p, bytes, { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' });
    if (error) throw error;
    return this.db.storage.from('lesson-audio').getPublicUrl(p).data.publicUrl;
  }
  async addPlay(id: string) { await this.db.rpc('increment_plays', { p_id: id }); }
}

/* ---------------- local JSON file ---------------- */
interface FileDb {
  lessons: Record<string, LessonRow>;
  steps: Record<string, StepRow>;
  asides: Record<string, Seg[]>;
}
const DATA_DIR = process.env.VERCEL ? '/tmp/chalk-data' : path.join(process.cwd(), '.chalk-data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
let cache: FileDb | null = null;
let writing: Promise<void> = Promise.resolve();

async function load(): Promise<FileDb> {
  if (cache) return cache;
  try { cache = JSON.parse(await fs.readFile(DB_FILE, 'utf8')) as FileDb; }
  catch { cache = { lessons: {}, steps: {}, asides: {} }; }
  return cache;
}
function persist() {
  writing = writing.then(async () => {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const tmp = DB_FILE + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(cache));
    await fs.rename(tmp, DB_FILE);
  }).catch((e) => console.error('[chalk] could not save local db', e));
  return writing;
}
function score(q: string, l: LessonRow) {
  const words = q.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const hay = `${l.title} ${l.query} ${l.subject}`.toLowerCase();
  if (!words.length) return 0;
  return words.filter((w) => hay.includes(w)).length / words.length;
}

class FileStore implements Store {
  async createLesson(query: string, userId: string | null) {
    const db = await load();
    const id = randomUUID();
    db.lessons[id] = { id, slug: null, query, title: null, subject: null, outline: null, status: 'generating', step_count: null, duration_s: null, created_by: userId, plays: 0, created_at: new Date().toISOString() };
    await persist();
    return id;
  }
  async getLesson(id: string) {
    const db = await load();
    return db.lessons[id] ?? Object.values(db.lessons).find((l) => l.slug === id) ?? null;
  }
  async updateLesson(id: string, patch: Record<string, unknown>) {
    const db = await load();
    const { embedding: _e, completed_at: _c, ...rest } = patch;
    if (db.lessons[id]) Object.assign(db.lessons[id], rest);
    await persist();
  }
  async getStep(id: string, idx: number) { return (await load()).steps[`${id}:${idx}`] ?? null; }
  async claimStep(id: string, idx: number): Promise<Claim> {
    const db = await load();
    const k = `${id}:${idx}`;
    const row = db.steps[k];
    if (row?.status === 'ready') return 'ready';
    if (row && row.status === 'generating' && Date.now() - new Date(row.started_at).getTime() < STALE_MS) return 'busy';
    db.steps[k] = { status: 'generating', data: null, started_at: new Date().toISOString() };
    await persist();
    return 'claimed';
  }
  async saveStep(id: string, idx: number, data: Step) {
    const db = await load();
    db.steps[`${id}:${idx}`] = { status: 'ready', data, started_at: new Date().toISOString() };
    await persist();
  }
  async failStep(id: string, idx: number) {
    const db = await load();
    const r = db.steps[`${id}:${idx}`];
    if (r) r.status = 'failed';
    await persist();
  }
  async allSteps(id: string) {
    const db = await load();
    return Object.entries(db.steps).filter(([k, v]) => k.startsWith(id + ':') && v.status === 'ready' && v.data).map(([, v]) => v.data!).sort((a, b) => a.index - b.index);
  }
  async library(limit: number) {
    const db = await load();
    return Object.values(db.lessons).filter((l) => l.status === 'complete' && !l.hidden).sort((a, b) => b.plays - a.plays || b.created_at.localeCompare(a.created_at)).slice(0, limit).map(toItem);
  }
  async search(q: string, _e: number[] | null, limit: number) {
    const db = await load();
    return Object.values(db.lessons).filter((l) => l.status === 'complete' && !l.hidden).map((l) => ({ l, s: score(q, l) })).filter((x) => x.s >= 0.5)
      .sort((a, b) => b.s - a.s).slice(0, limit).map((x) => ({ ...toItem(x.l), score: x.s }));
  }
  async getAside(lessonId: string, step: number, kind: string, key: string) { return (await load()).asides[`${lessonId}:${step}:${kind}:${key}`] ?? null; }
  async saveAside(lessonId: string, step: number, kind: string, key: string, segs: Seg[]) {
    const db = await load();
    db.asides[`${lessonId}:${step}:${kind}:${key}`] = segs;
    await persist();
  }
  async saveAudio(p: string, bytes: Buffer) {
    const file = path.join(DATA_DIR, 'audio', p);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes);
    return `/api/audio/${p}`;
  }
  async addPlay(id: string) {
    const db = await load();
    if (db.lessons[id]) db.lessons[id].plays++;
    await persist();
  }
}
const toItem = (l: LessonRow): LibItem => ({ id: l.id, slug: l.slug, title: l.title || l.query, subject: l.subject, query: l.query, step_count: l.step_count, duration_s: l.duration_s, plays: l.plays });

export const AUDIO_DIR = path.join(DATA_DIR, 'audio');
export const store: Store = mode === 'full' ? new SupabaseStore() : new FileStore();
