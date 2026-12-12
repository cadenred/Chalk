import { fail, json } from '@/lib/server/http';
import { mode } from '@/lib/server/env';
import { admin, currentUser } from '@/lib/server/supabase';

export const dynamic = 'force-dynamic';

/** USD per million tokens (input, output, cached input). Estimates: check current price pages. */
const RATES: Record<string, [number, number, number]> = {
  'claude-sonnet-5-5': [2, 10, 0.1],
  'claude-haiku-5-5': [0.1, 0.5, 0.01],
  'claude-opus-5-5': [4, 20, 0.2],
};
/** Gemini paid-tier rates come from env (CHALK_GEMINI_PRICE="in,out" per million), since the free tier costs nothing. */
const geminiRate = (process.env.CHALK_GEMINI_PRICE || '').split(',').filter(Boolean).map(Number);
/** Google Neural2 voices, USD per million characters (override with CHALK_TTS_PRICE). */
const TTS_PER_M = Number(process.env.CHALK_TTS_PRICE || 16);

interface Row { lesson_id: string | null; kind: string; provider: string | null; model: string | null; input_tokens: number; output_tokens: number; cached_tokens: number; thinking_tokens: number; tts_chars: number }

const geminiPriced = geminiRate.length >= 2 && geminiRate.every((x) => Number.isFinite(x));

function usd(r: Row) {
  if (r.provider === 'google-tts') return (r.tts_chars / 1e6) * TTS_PER_M;
  if (r.provider === 'gemini') {
    if (!geminiPriced) return 0;
    return ((r.input_tokens + r.cached_tokens) * geminiRate[0] + (r.output_tokens + r.thinking_tokens) * geminiRate[1]) / 1e6;
  }
  const k = Object.keys(RATES).find((m) => (r.model || '').startsWith(m));
  if (!k) return 0;
  const [i, o, c] = RATES[k];
  return (r.input_tokens * i + r.output_tokens * o + r.cached_tokens * c) / 1e6;
}

/** Owner only: average real cost per lesson and per question over the last 30 days. */
export async function GET() {
  if (mode !== 'full') return fail(400, 'Costs need Supabase.');
  const u = await currentUser();
  if (!u?.owner) return fail(403, 'Owners only.');
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  const { data, error } = await admin().from('usage_log')
    .select('lesson_id,kind,provider,model,input_tokens,output_tokens,cached_tokens,thinking_tokens,tts_chars')
    .gte('created_at', since).order('created_at', { ascending: false }).limit(20000);
  if (error) return fail(500, `Could not read usage: ${error.message}. Did you run the 0002 migration?`);
  const rows = (data || []) as Row[];
  const lessons = new Map<string, { usd: number; tokens: number; thinking: number; tts: number }>();
  const asks = { n: 0, usd: 0 };
  const byKind: Record<string, { usd: number; input: number; output: number; thinking: number; cached: number; tts: number; calls: number }> = {};
  for (const r of rows) {
    const c = usd(r);
    const k = (byKind[r.kind] ||= { usd: 0, input: 0, output: 0, thinking: 0, cached: 0, tts: 0, calls: 0 });
    k.usd += c; k.input += r.input_tokens; k.output += r.output_tokens; k.thinking += r.thinking_tokens; k.cached += r.cached_tokens; k.tts += r.tts_chars; k.calls++;
    if (['lesson', 'image', 'tts'].includes(r.kind) && r.lesson_id) {
      const l = lessons.get(r.lesson_id) || { usd: 0, tokens: 0, thinking: 0, tts: 0 };
      l.usd += c; l.tokens += r.input_tokens + r.output_tokens + r.cached_tokens; l.thinking += r.thinking_tokens; l.tts += r.tts_chars;
      lessons.set(r.lesson_id, l);
    }
    if (r.kind === 'ask') { asks.n++; asks.usd += c; }
  }
  const L = [...lessons.values()].filter((l) => l.tokens > 0);
  const avg = (f: (l: (typeof L)[number]) => number) => (L.length ? L.reduce((t, l) => t + f(l), 0) / L.length : 0);
  return json({
    days: 30,
    lessons: L.length,
    perLesson: { usd: avg((l) => l.usd), tokens: avg((l) => l.tokens), thinking: avg((l) => l.thinking), ttsChars: avg((l) => l.tts) },
    perAsk: { n: asks.n, usd: asks.n ? asks.usd / asks.n : 0 },
    byKind,
    geminiPriced,
  });
}
