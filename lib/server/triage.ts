/* What did the learner mean? One small-model call per typed or spoken ask, deciding between a question about
 * the lesson, a change of direction, and a whole new topic. Pure on purpose (the model call is passed in),
 * so tests can stub it. */

export type Intent = 'question' | 'direction' | 'new_topic' | 'unclear';
export interface Triage { intent: Intent; say: string; topic: string }

export const TRIAGE_SYSTEM = `You help Creide, an app that teaches with short narrated whiteboard lessons. A learner is part way through a lesson and has just said or typed something. Work out what they mean, as a thoughtful human teacher would. Do not go by keywords.

Choose ONE intent:
- "question": they want something about what is being taught or shown explained or answered (a follow-up, a doubt, a "why", a "what does that mean"), and the lesson can stay where it is.
- "direction": the subject is still the lesson's subject or goal, but they want the lesson to go somewhere else or to be taught another way. For example they correct it ("no, I mean..."), say what they actually want to learn ("I actually want to know how to earn a billion", "okay so I want the real way"), say they don't want what it's doing, or ask for another approach, example, pace or depth.
- "new_topic": they want something about a clearly different subject, which would be its own lesson (bananas in a lesson about becoming a billionaire).
- "unclear": you truly can't tell.

Also write "say": what Creide says to them, in one or two short, warm, plain sentences, spoken to the learner (no markdown, no emoji).
- direction: show you understood what they want, say honestly that this lesson doesn't go that way, then ask "Want to change direction?". Example: "Ah, you want to know how to actually make the money. This lesson doesn't go that way. Want to change direction?"
- new_topic: "That sounds like a whole new lesson. Want to start a new lesson on <the topic in a few words>?"
- question or unclear: "" (empty).
Also "topic": for new_topic, the new topic in a few words; otherwise "".

Never refuse, lecture, or mention the app, a window, or limits. Reply with ONE JSON object only: {"intent":"...","say":"...","topic":"..."}`;

export function triagePrompt(o: { title: string; steps: string[]; at: number; recent: string[]; text: string }) {
  return `Lesson: ${JSON.stringify(o.title)}
Steps:
${o.steps.map((s, i) => `${i + 1}. ${s}${i === o.at ? '   <- learner is here' : ''}`).join('\n')}
${o.recent.length ? `What they asked earlier (oldest first):\n${o.recent.map((q) => '- ' + JSON.stringify(q)).join('\n')}\n` : ''}They just said: ${JSON.stringify(o.text)}`;
}

const INTENTS: Intent[] = ['question', 'direction', 'new_topic', 'unclear'];

export function parseTriage(raw: string): Triage {
  let j: Record<string, unknown> | null = null;
  try { j = JSON.parse(raw.replace(/^[^{]*/, '').replace(/[^}]*$/, '')); } catch { /* unclear */ }
  const intent = (INTENTS.includes(j?.intent as Intent) ? j!.intent : 'unclear') as Intent;
  const topic = String(j?.topic ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  let say = String(j?.say ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  // a card with nothing to say would be a blank sheet: fall back to plain words
  if (intent === 'direction' && !say) say = "This lesson doesn't go that way. Want to change direction?";
  if (intent === 'new_topic' && !say) say = topic ? `That sounds like a whole new lesson. Want to start a new lesson on ${topic}?` : 'That sounds like a whole new lesson. Want to start a new lesson?';
  return { intent, say: intent === 'question' || intent === 'unclear' ? '' : say, topic };
}

export async function runTriage(o: { title: string; steps: string[]; at: number; recent: string[]; text: string }, call: (system: string, content: string) => Promise<string>): Promise<Triage> {
  try { return parseTriage(await call(TRIAGE_SYSTEM, triagePrompt(o))); } catch { return { intent: 'unclear', say: '', topic: o.text.slice(0, 60) }; }
}

/** Changing a shared (or finished, public) lesson makes the learner their own copy, and a new day's change costs a lesson. */
export function costInfo(o: { mine: boolean; status: string; hidden: boolean; owner: boolean; sameDay: boolean; isStatic?: boolean }) {
  const inPlace = !o.isStatic && o.mine && (o.status !== 'complete' || o.hidden);
  return { copy: !inPlace, cost: !o.owner && !o.sameDay };
}

/** Stand-in for the model in CHALK_FAKE_AI mode, so the cards can be tried without keys. */
export function fakeTriage(text: string): string {
  if (/\b(banana|football|recipe|bitcoin)\b/i.test(text)) return JSON.stringify({ intent: 'new_topic', say: '', topic: 'bananas' });
  if (/^\s*(why|what is|what does|how does)\b[^.]*\?\s*$/i.test(text)) return JSON.stringify({ intent: 'question', say: '', topic: '' });
  return JSON.stringify({ intent: 'direction', say: '', topic: '' });
}
