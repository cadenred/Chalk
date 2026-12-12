import 'server-only';
import { parseJsonLine, quickText } from './ai';
import { aiOn, env } from './env';

/*
 * What a new lesson request may become (policy, change the lists to taste):
 *  refuse  - sexually explicit / porn-style, or anything sexual involving minors. No lesson, no charge.
 *  private - sex education and sexual health: taught to the person who asked, never put in the shared library.
 *  ok      - everything else.
 */
export type Verdict = 'ok' | 'private' | 'refuse';

export const REFUSED_MSG = "Chalk doesn't make explicit sexual lessons. Try a health or biology question instead.";

const MINORS = /\b(child|children|kids?|minors?|under ?age|loli|preteens?)\b/i;
const SEXUAL = /\b(nude|naked|porn\w*|erotic\w*|sexy|sexual acts?|have sex|having sex)\b/i;
const REFUSE = /\b(porn\w*|hentai|nsfw|xxx|blow ?jobs?|hand ?jobs?|anal sex|oral sex|sex positions?|fetish\w*|bdsm|kinks?|kinky|orgasms?|masturbat\w*|nudes?|erotic\w*|onlyfans|threesomes?|deep ?throat\w*|sexting|strip ?tease|how to (have|get) sex|seduc\w+ (a|her|him))\b/i;
const PRIVATE = /\b(sex|sexual\w*|contracepti\w*|condoms?|std|stds|sti|stis|hiv|puberty|menstrua\w*|pregnan\w*|abortion|erections?|genital\w*|penis|vagina\w*|vulva|testic\w*|libido|intercourse|ovulation|sperm|virginity|birth control)\b/i;

/** Instant keyword check, no AI. */
export function keywordVerdict(q: string): Verdict {
  if (REFUSE.test(q) || (MINORS.test(q) && SEXUAL.test(q))) return 'refuse';
  if (PRIVATE.test(q)) return 'private';
  return 'ok';
}

const SYSTEM = `You screen lesson requests for Chalk, a teaching app used by students. Its finished lessons go into a public library that anyone can browse.
Classify the request:
- "refuse": sexually explicit or pornographic, sexual techniques, fetishes, or anything sexual involving minors.
- "private": legitimate sex education or sexual/reproductive health (contraception, STIs, puberty, pregnancy), or other topics that are fine to teach one person but not to show every student browsing a library.
- "ok": everything else, including ordinary biology, medicine and anatomy.
Reply with one JSON object and nothing else: {"verdict": "ok" | "private" | "refuse"}`;

/**
 * Keyword check first, then the cheap model. The model can only make things stricter, never looser,
 * and if it's slow or fails the keyword answer stands.
 */
export async function moderate(query: string): Promise<Verdict> {
  const kw = keywordVerdict(query);
  if (kw === 'refuse' || !aiOn || env.fakeAi) return kw;
  try {
    const text = await Promise.race([
      quickText({ model: env.quickModel, system: SYSTEM, content: `Request: ${JSON.stringify(query)}`, maxTokens: 60, effort: 'low', kind: 'intent' }),
      new Promise<string>((res) => setTimeout(() => res(''), 3000)),
    ]);
    const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    const v = j?.verdict;
    if (v === 'refuse') return 'refuse';
    if (v === 'private') return 'private';
    return kw;
  } catch (e) {
    console.error('[chalk] moderation', e);
    return kw;
  }
}
