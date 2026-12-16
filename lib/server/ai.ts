import 'server-only';
import { protectLatex } from '../tex';
import Anthropic from '@anthropic-ai/sdk';
import { backupModel, backupOn, env, provider } from './env';
import { geminiQuick, geminiStream } from './gemini';
import { logUsage } from './usage';
import { als } from './usage-scope';
import { usd } from './costs';
import { addGuestSpend } from './guest-budget';

/** Lessons that switched to the backup AI on this server instance (the usage log covers other instances). */
const onBackup = new Set<string>();
export const lessonOnBackup = (id: string) => onBackup.has(id);

/** Helper jobs go to Claude when it's set up as the backup (see quickText). */
export const helpersOnClaude = backupOn;

const isBusy = (e: unknown) => !!(e as { busy?: boolean })?.busy;

/** Gemini first; when it's out of quota or down, pass holders and the owner quietly get Claude instead. */
async function withBackup<T>(main: () => Promise<T>, backup: () => Promise<T>, started: () => boolean): Promise<T> {
  const s = als.getStore();
  // the owner's testing switch in Admin
  if (s?.force === 'claude' && env.anthropicKey) return backup();
  if (s?.force === 'gemini') return main();
  if (provider !== 'gemini') return main();
  // pass holders: Claude first; the main AI only steps in if Claude fails before anything was sent
  if (s?.claudeFirst && env.anthropicKey) {
    try { return await backup(); } catch (e) {
      if (started()) throw e;
      console.warn(`[chalk] Claude failed for a pass holder (${e instanceof Error ? e.message : e}); using the main AI`);
      return main();
    }
  }
  if (s?.backup && backupOn) return backup();
  try {
    return await main();
  } catch (e) {
    if (!isBusy(e) || !backupOn || !s?.priority || started()) throw e;
    console.warn(`[chalk] main AI busy (${e instanceof Error ? e.message : e}); switching ${s.lessonId ? `lesson ${s.lessonId}` : 'this request'} to the backup AI`);
    s.backup = true;
    if (s.lessonId && s.kind === 'lesson') onBackup.add(s.lessonId);
    return backup();
  }
}

function claudeUsage(model: string, u: { input_tokens?: number | null; output_tokens?: number | null; cache_read_input_tokens?: number | null; cache_creation_input_tokens?: number | null } | undefined, kind?: string) {
  if (!u) return;
  // input_tokens excludes cached reads/writes; count writes as input and reads as cached
  const row = { provider: 'claude', model, input: (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), output: u.output_tokens ?? 0, cached: u.cache_read_input_tokens ?? 0, kind };
  logUsage(row);
  // Guest lessons on the backup AI draw from a daily budget (CHALK_GUEST_BACKUP_USD_DAY).
  if (als.getStore()?.budget) addGuestSpend(usd({ lesson_id: null, kind: kind ?? 'lesson', provider: 'claude', model, input_tokens: row.input, output_tokens: row.output, cached_tokens: row.cached, thinking_tokens: 0, tts_chars: 0 }));
}

let _client: Anthropic | null = null;
export function claude() {
  if (!_client) _client = new Anthropic({ apiKey: env.anthropicKey, maxRetries: 2 });
  return _client;
}

export interface ToolDef {
  tool: Anthropic.Tool;
  run: (input: Record<string, unknown>) => Promise<unknown> | unknown;
}

/**
 * Streams a reply as text, running client tools when the model calls them and
 * continuing until it ends its turn. `onText` gets text deltas as they arrive.
 */
export async function streamWithTools(opts: {
  model: string;
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools?: ToolDef[];
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high';
  onText: (delta: string) => void;
  signal?: AbortSignal;
  /** Use the backup AI straight away (a redraw for pass holders and first lessons). */
  forceBackup?: boolean;
}) {
  let sent = false;
  const o = { ...opts, onText: (d: string) => { sent = true; opts.onText(d); } };
  if (opts.forceBackup) { await claudeStream({ ...o, model: backupModel }); return; }
  await withBackup<unknown>(() => (provider === 'gemini' ? geminiStream(o) : claudeStream(o)), () => claudeStream({ ...o, model: backupModel }), () => sent);
}

async function claudeStream(opts: Parameters<typeof streamWithTools>[0]) {
  const messages = [...opts.messages];
  const tools = opts.tools ?? [];
  for (let turn = 0; turn < 4; turn++) {
    const stream = claude().beta.messages.stream(
      {
        model: opts.model,
        // Haiku has no server-side fallback; Sonnet/Opus fall back on a refusal instead of failing the lesson.
        ...(/haiku/.test(opts.model) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
        max_tokens: opts.maxTokens ?? 16000,
        system: [{ type: 'text', text: opts.system, cache_control: { type: 'ephemeral' } }],
        messages,
        ...(tools.length ? { tools: tools.map((t) => ({ ...t.tool, eager_input_streaming: true })) } : {}),
        ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
      },
      { signal: opts.signal },
    );
    stream.on('text', (d) => opts.onText(d));
    const msg = await stream.finalMessage();
    claudeUsage(msg.model || opts.model, msg.usage);
    if (msg.stop_reason === 'refusal') throw new Error('The model declined this request.');
    if (msg.stop_reason !== 'tool_use') return msg;
    const uses = msg.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
    messages.push({ role: 'assistant', content: msg.content });
    const results: Anthropic.Beta.BetaToolResultBlockParam[] = await Promise.all(
      uses.map(async (u) => {
        const def = tools.find((t) => t.tool.name === u.name);
        if (!def || typeof u.input !== 'object' || u.input === null) return { type: 'tool_result' as const, tool_use_id: u.id, is_error: true, content: 'Unknown tool or invalid input' };
        try {
          const out = await def.run(u.input as Record<string, unknown>);
          return { type: 'tool_result' as const, tool_use_id: u.id, content: JSON.stringify(out) };
        } catch (e) {
          return { type: 'tool_result' as const, tool_use_id: u.id, is_error: true, content: e instanceof Error ? e.message : 'Tool failed' };
        }
      }),
    );
    messages.push({ role: 'user', content: results });
  }
  throw new Error('Too many tool rounds');
}

/** One-shot JSON-ish text reply. */
export async function quickText(opts: { model: string; system: string; content: Anthropic.ContentBlockParam[] | string; maxTokens?: number; effort?: 'low' | 'medium' | 'high'; kind?: string; helper?: boolean }) {
  // Small helper jobs (safety check, question check, finding parts in a photo) run on Claude when its key
  // is set, so Gemini's free allowance is kept for lesson steps. If Claude fails, Gemini still answers.
  if (opts.helper && helpersOnClaude) {
    try { return await claudeQuick({ ...opts, model: backupModel }); } catch (e) { console.warn('[chalk] helper on backup AI failed, using main AI', e instanceof Error ? e.message : e); return geminiQuick(opts); }
  }
  return withBackup(() => (provider === 'gemini' ? geminiQuick(opts) : claudeQuick(opts)), () => claudeQuick({ ...opts, model: backupModel }), () => false);
}

async function claudeQuick(opts: Parameters<typeof quickText>[0]) {
  const msg = await claude().messages.create({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 4000,
    system: opts.system,
    messages: [{ role: 'user', content: opts.content }],
    ...(opts.effort ? { output_config: { effort: opts.effort } } : {}),
  });
  claudeUsage(msg.model || opts.model, msg.usage, opts.kind);
  return msg.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('');
}

/**
 * Pulls complete JSON objects out of streamed text, whether the model writes one per line
 * or pretty-prints them over several lines, and ignores anything around them (code fences, prose).
 */
export class JsonObjects {
  private buf = '';
  private depth = 0;
  private inStr = false;
  private esc = false;
  private start = -1;
  constructor(private onObj: (o: Record<string, unknown>) => void) {}
  push(d: string) {
    for (const ch of d) {
      this.buf += ch;
      const i = this.buf.length - 1;
      if (this.inStr) {
        if (this.esc) this.esc = false;
        else if (ch === '\\') this.esc = true;
        else if (ch === '"') this.inStr = false;
        continue;
      }
      if (ch === '"') { if (this.depth > 0) this.inStr = true; continue; }
      if (ch === '{') { if (this.depth === 0) this.start = i; this.depth++; }
      else if (ch === '}' && this.depth > 0) {
        this.depth--;
        if (this.depth === 0 && this.start >= 0) {
          const o = parseJsonLine(this.buf.slice(this.start, i + 1));
          this.buf = '';
          this.start = -1;
          if (o) this.onObj(o);
        }
      }
    }
    if (this.depth === 0 && this.buf.length > 4000) this.buf = '';
  }
  flush() { this.buf = ''; this.depth = 0; this.inStr = false; this.start = -1; }
}

/** Splits streamed text into complete lines. */
export class LineSplitter {
  private buf = '';
  constructor(private onLine: (line: string) => void) {}
  push(d: string) {
    this.buf += d;
    let i: number;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const l = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (l) this.onLine(l);
    }
  }
  flush() { const l = this.buf.trim(); this.buf = ''; if (l) this.onLine(l); }
}

/** Parse a model-written JSON line, tolerating code fences and trailing commas. */
export function parseJsonLine(l: string): Record<string, unknown> | null {
  let s = l.trim();
  if (!s.startsWith('{')) return null;
  s = protectLatex(s.replace(/,\s*([}\]])/g, '$1'));
  try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
