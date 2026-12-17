import 'server-only';
import type Anthropic from '@anthropic-ai/sdk';
import { env } from './env';
import { logUsage } from './usage';
import type { ToolDef } from './ai';

/**
 * Gemini as a stand-in brain (CHALK_AI=gemini). Same inputs as the Claude helpers in ai.ts,
 * so the rest of the app doesn't know which model is answering. Uses the REST API directly.
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

type Part = { text?: string; thought?: boolean; functionCall?: { name: string; args?: Record<string, unknown>; id?: string }; functionResponse?: unknown; inlineData?: { mimeType: string; data: string }; thoughtSignature?: string };
type Content = { role: 'user' | 'model'; parts: Part[] };

function thinking(effort?: string) {
  return { thinkingConfig: { thinkingLevel: effort === 'high' ? 'high' : 'low' } };
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((r) => { const t = setTimeout(r, ms); signal?.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });

/** Seconds Gemini asks us to wait (RetryInfo.retryDelay like "17s"), if it says. */
function retryDelay(text: string) {
  const m = text.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? parseFloat(m[1]) : null;
}

/** The AI service is out of quota or overloaded. The message is for logs and Admin only; users see a plain "busy" note. */
export class BusyError extends Error {
  busy = true;
  constructor(message: string) { super(message); this.name = 'BusyError'; }
}

const HEADER_MS = 15_000;
// Once the AI has said it's busy, don't make the next learner wait through the same failure:
// for a while every call answers "busy" at once (a used-up daily quota lasts much longer than a per-minute limit).
let busyUntil = 0;
let busyWhy = '';
function markBusy(why: string, ms: number): BusyError {
  busyUntil = Date.now() + ms; busyWhy = why;
  return new BusyError(why);
}
const IDLE_MS = 60_000;

async function call(path: string, body: Record<string, unknown>, signal?: AbortSignal) {
  if (Date.now() < busyUntil) throw new BusyError(`${busyWhy} (remembered, not asked again yet)`);
  const go = async (b: Record<string, unknown>) => {
    // Fail fast: a used-up daily quota never retries, and a per-minute limit or a brief outage
    // gets one short retry, so the learner hears back in seconds instead of waiting on long retry loops.
    for (let attempt = 0; ; attempt++) {
      // A request that gets no answer at all in 45 seconds counts as "busy", so the backup AI (or the busy note) takes over
      // instead of the learner waiting minutes on a stalled call.
      const stall = new AbortController();
      const timer = setTimeout(() => stall.abort(), HEADER_MS);
      const both = signal ? AbortSignal.any([signal, stall.signal]) : stall.signal;
      let r: Response;
      try {
        r = await fetch(`${BASE}/${env.geminiModel}:${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': env.geminiKey }, body: JSON.stringify(b), signal: both });
      } catch (e) {
        if (stall.signal.aborted && !signal?.aborted) throw markBusy(`Gemini: no answer in ${HEADER_MS / 1000}s.`, 20_000);
        throw e;
      } finally { clearTimeout(timer); }
      if (![429, 500, 503].includes(r.status) || attempt >= 1 || signal?.aborted) return r;
      const t = await r.clone().text();
      if (r.status === 429 && /per.?day|daily/i.test(t)) return r;
      const asked = retryDelay(t);
      if (asked !== null && asked > 6) return r;
      const wait = Math.min(6, asked ?? 2);
      console.warn(`[chalk] gemini ${r.status}, retrying once in ${wait}s`);
      await sleep(wait * 1000, signal);
    }
  };
  let res = await go(body);
  // Some models don't take a thinking level; try once more without it.
  if (res.status === 400) {
    const t = await res.text();
    if (/thinking/i.test(t)) {
      const gc = { ...(body.generationConfig as Record<string, unknown>) };
      delete gc.thinkingConfig;
      res = await go({ ...body, generationConfig: gc });
    } else throw new Error(`Gemini 400: ${t.slice(0, 300)}`);
  }
  if (!res.ok) {
    const t = await res.text();
    if (res.status === 429) { const daily = /per.?day|daily/i.test(t); throw markBusy(daily ? 'Gemini 429: free daily quota used up (resets at midnight Pacific time).' : 'Gemini 429: per-minute rate limit.', daily ? 30 * 60_000 : 45_000); }
    if (res.status === 503 || res.status === 500) throw markBusy(`Gemini ${res.status}: ${t.slice(0, 200)}`, 30_000);
    throw new Error(`Gemini ${res.status}: ${t.slice(0, 300)}`);
  }
  return res;
}

interface UsageMeta { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number; toolUsePromptTokenCount?: number }
function geminiUsage(u: UsageMeta | undefined, kind?: string) {
  if (!u) return;
  const cached = u.cachedContentTokenCount ?? 0;
  logUsage({ provider: 'gemini', model: env.geminiModel, input: (u.promptTokenCount ?? 0) + (u.toolUsePromptTokenCount ?? 0) - cached, output: u.candidatesTokenCount ?? 0, thinking: u.thoughtsTokenCount ?? 0, cached, kind });
}

function checkFinish(reason?: string) {
  if (reason === 'MAX_TOKENS') console.warn('[chalk] gemini hit the output limit; the step may be cut short');
  if (reason && ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'RECITATION'].includes(reason)) throw new Error('The model declined this request.');
}

export async function geminiStream(opts: {
  system: string;
  messages: Anthropic.Beta.BetaMessageParam[];
  tools?: ToolDef[];
  maxTokens?: number;
  effort?: 'low' | 'medium' | 'high';
  onText: (delta: string) => void;
  signal?: AbortSignal;
}) {
  const contents: Content[] = opts.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: typeof m.content === 'string' ? m.content : (m.content ?? []).map((b) => ('text' in b ? b.text : '')).join('\n') }],
  }));
  const tools = opts.tools ?? [];
  const toolCfg = tools.length
    ? { tools: [{ functionDeclarations: tools.map((t) => ({ name: t.tool.name, description: t.tool.description, parametersJsonSchema: t.tool.input_schema })) }] }
    : {};
  for (let turn = 0; turn < 4; turn++) {
    const res = await call('streamGenerateContent?alt=sse', {
      systemInstruction: { parts: [{ text: opts.system }] },
      contents,
      ...toolCfg,
      // thinking tokens count against this limit on Gemini, so leave plenty of room
      generationConfig: { maxOutputTokens: Math.max(32000, (opts.maxTokens ?? 16000) * 2), ...thinking(opts.effort) },
    }, opts.signal);
    const parts: Part[] = [];
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    let buf = '';
    let finish: string | undefined;
    let usage: UsageMeta | undefined;
    for (;;) {
      // no data for a minute: the stream stalled, treat it as busy
      let idle: ReturnType<typeof setTimeout> | undefined;
      const stalled = new Promise<never>((_, rej) => { idle = setTimeout(() => { reader.cancel().catch(() => {}); rej(markBusy(`Gemini: stream stalled for ${IDLE_MS / 1000}s.`, 45_000)); }, IDLE_MS); });
      const { value, done } = await Promise.race([reader.read(), stalled]).finally(() => clearTimeout(idle));
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let i: number;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        let j: { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string }; usageMetadata?: UsageMeta };
        try { j = JSON.parse(line.slice(5)); } catch { continue; }
        if (j.usageMetadata) usage = j.usageMetadata;
        if (j.promptFeedback?.blockReason) throw new Error('The model declined this request.');
        const c = j.candidates?.[0];
        if (c?.finishReason) finish = c.finishReason;
        for (const p of c?.content?.parts ?? []) {
          parts.push(p);
          if (p.text && !p.thought) opts.onText(p.text);
        }
      }
    }
    geminiUsage(usage);
    checkFinish(finish);
    const calls = parts.filter((p) => p.functionCall);
    if (!calls.length) return;
    // Send the model's own parts back unchanged (they carry thought signatures), then the tool results.
    contents.push({ role: 'model', parts });
    const results = await Promise.all(calls.map(async (p) => {
      const fc = p.functionCall!;
      const def = tools.find((t) => t.tool.name === fc.name);
      let response: Record<string, unknown>;
      try { response = def ? { result: await def.run(fc.args ?? {}) } : { error: 'Unknown tool' }; } catch (e) { response = { error: e instanceof Error ? e.message : 'Tool failed' }; }
      return { functionResponse: { name: fc.name, ...(fc.id ? { id: fc.id } : {}), response } };
    }));
    contents.push({ role: 'user', parts: results });
  }
  throw new Error('Too many tool rounds');
}

/** Fetch an image for Gemini. Throws if it can't, so the caller never asks about a picture the model can't see. */
async function imagePart(url: string): Promise<Part> {
  const ua = /set WIKIMEDIA_USER_AGENT/.test(env.wikimediaUA) ? `ChalkLessons/1.0 (${env.siteUrl})` : env.wikimediaUA;
  const r = await fetch(url, { headers: { 'user-agent': ua }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`image fetch ${r.status}`);
  const mimeType = (r.headers.get('content-type') || 'image/jpeg').split(';')[0];
  if (!/^image\/(jpeg|png|webp|gif)$/.test(mimeType)) throw new Error(`image type ${mimeType}`);
  const data = Buffer.from(await r.arrayBuffer()).toString('base64');
  return { inlineData: { mimeType, data } };
}

export async function geminiQuick(opts: { system: string; content: Anthropic.ContentBlockParam[] | string; maxTokens?: number; effort?: 'low' | 'medium' | 'high'; kind?: string }) {
  const parts: Part[] = [];
  if (typeof opts.content === 'string') parts.push({ text: opts.content });
  else for (const b of opts.content) {
    if (b.type === 'text') parts.push({ text: b.text });
    else if (b.type === 'image' && b.source.type === 'url') parts.push(await imagePart(b.source.url));
    else if (b.type === 'image' && b.source.type === 'base64') parts.push({ inlineData: { mimeType: b.source.media_type, data: b.source.data } });
  }
  const res = await call('generateContent', {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: 'user', parts }],
    generationConfig: { maxOutputTokens: opts.maxTokens ?? 4000, ...thinking(opts.effort) },
  });
  const j = (await res.json()) as { candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]; usageMetadata?: UsageMeta };
  geminiUsage(j.usageMetadata, opts.kind);
  checkFinish(j.candidates?.[0]?.finishReason);
  return (j.candidates?.[0]?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
}
