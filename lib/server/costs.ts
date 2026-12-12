/* AI and voice prices for the owner's cost views. Estimates: check the providers' price pages. */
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

export interface Row { lesson_id: string | null; kind: string; provider: string | null; model: string | null; input_tokens: number; output_tokens: number; cached_tokens: number; thinking_tokens: number; tts_chars: number }

export const geminiPriced = geminiRate.length >= 2 && geminiRate.every((x) => Number.isFinite(x));

export function usd(r: Row) {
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

