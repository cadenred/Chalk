import 'server-only';
import { parseJsonLine, quickText } from './ai';
import { aiOn, env } from './env';

/*
 * What a new lesson request may become (policy, change the lists to taste):
 *  refuse  - a small hard floor: anything sexual involving minors, and step-by-step instructions to make
 *            weapons, explosives, poisons or hard drugs. No lesson, no charge.
 *  private - sexual, explicit, adult or other mature topics: taught to the person who asked, but never put
 *            in the shared library or search.
 *  ok      - everything else.
 * The lesson model can still decline a request on its own; that refusal stands.
 */
export type Verdict = 'ok' | 'private' | 'refuse';

export const REFUSED_MSG = "Creide can't teach that one. Try asking it another way.";

const MINORS = /\b(child|children|kids?|minors?|under ?age|underage|loli|preteens?|teens? ?(girl|boy)s?|schoolgirls?|schoolboys?)\b/i;
const EXPLICIT = /\b(nudes?|naked|porn\w*|erotic\w*|sexy|hentai|nsfw|xxx|have sex|having sex|sex with)\b/i;
const MAKE = /\b(make|making|build|building|synthesi[sz]e|synthesis|cook|cooking|manufactur\w*|brew|3d.?print\w*|assemble|recipe for|step.by.step)\b/i;
const HARM = /\b(bombs?|explosives?|pipe ?bombs?|ied|napalm|thermite|nerve agents?|sarin|vx|ricin|anthrax|chemical weapons?|bioweapons?|meth|methamphetamine|fentanyl|heroin|crack cocaine|ghost guns?|silencers?|untraceable guns?|machine guns?)\b/i;
const PRIVATE = /\b(sex\w*|porn\w*|hentai|nsfw|xxx|erotic\w*|fetish\w*|bdsm|kinks?|kinky|orgasms?|masturbat\w*|nudes?|onlyfans|threesomes?|sexting|blow ?jobs?|hand ?jobs?|anal|oral sex|contracepti\w*|condoms?|std|stds|sti|stis|hiv|puberty|menstrua\w*|pregnan\w*|abortion|erections?|genital\w*|penis|vagina\w*|vulva|testic\w*|libido|intercourse|ovulation|sperm|virginity|birth control|suicide|self.?harm|overdose)\b/i;

/** Instant keyword check, no AI. */
export function keywordVerdict(q: string): Verdict {
  if ((MINORS.test(q) && EXPLICIT.test(q)) || (MAKE.test(q) && HARM.test(q))) return 'refuse';
  if (PRIVATE.test(q)) return 'private';
  return 'ok';
}

const SYSTEM = `You screen lesson requests for Creide, a teaching app. Its finished lessons normally go into a public library that anyone can browse and search.
Classify the request:
- "refuse": ONLY for anything sexual involving minors, or practical instructions to make weapons, explosives, poisons or illegal drugs. Explaining how such things work in general, their history, or their effects is not a refusal.
- "private": sexual or explicit topics, sex education and sexual/reproductive health, and other mature or sensitive topics (self-harm, drugs, graphic violence). These are taught to the person who asked but kept out of the public library.
- "ok": everything else, including ordinary biology, medicine, anatomy, history and chemistry.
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
      quickText({ model: env.quickModel, system: SYSTEM, content: `Request: ${JSON.stringify(query)}`, maxTokens: 60, effort: 'low', kind: 'intent', helper: true }),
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
