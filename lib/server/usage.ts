import 'server-only';
/* Records real AI and voice usage per lesson and question, so prices can be set from real costs. */
import { mode } from './env';
import { admin } from './supabase';
import { als } from './usage-scope';

export { usageScope } from './usage-scope';

export interface Usage {
  provider: string;
  model?: string;
  input?: number;
  output?: number;
  cached?: number;
  thinking?: number;
  ttsChars?: number;
  /** Overrides the scope's kind, e.g. 'image' for a vision call made while writing a lesson. */
  kind?: string;
}

/** Fire-and-forget: never slows or breaks a lesson. */
export function logUsage(u: Usage) {
  if (mode !== 'full') return;
  const s = als.getStore();
  const row = {
    user_id: s?.userId ?? null,
    lesson_id: s?.lessonId ?? null,
    kind: u.kind ?? s?.kind ?? 'other',
    provider: u.provider,
    model: u.model ?? null,
    input_tokens: Math.round(u.input ?? 0),
    output_tokens: Math.round(u.output ?? 0),
    cached_tokens: Math.round(u.cached ?? 0),
    thinking_tokens: Math.round(u.thinking ?? 0),
    tts_chars: Math.round(u.ttsChars ?? 0),
  };
  admin().from('usage_log').insert(row).then(({ error }) => { if (error) console.warn('[chalk] usage log', error.message); }, () => {});
}
