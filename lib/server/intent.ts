import { parseJsonLine, quickText } from './ai';
import { aiOn, env } from './env';

export interface Clarify { question: string; options: { label: string; query: string }[] }

const SYSTEM = `You screen requests to Creide, an app that teaches any topic as a short narrated whiteboard lesson.
Decide if the request is clear enough to teach right away.
Ask only when it really is unclear:
- the key word has several common, unrelated meanings and nothing picks one (e.g. "mercury": planet, element, god; "cell": biology, battery, prison);
- or the topic is far too broad for a 5-minute lesson (e.g. "teach me physics"), so offer angles or starting points.
Do not ask when one meaning clearly dominates for a student, or the request already says enough.
"Chalk" or "Creide" on its own means the rock or blackboard chalk or similar, not this app (Creide was formerly called Chalk).
Reply with one JSON object and nothing else:
{"clear": true}
or
{"clear": false, "question": "<short question>", "options": [{"label": "<2-5 words>", "query": "<full request to teach, rewritten>"}]}
Give 2 to 4 options.`;

/** Fast check before a new lesson. Never throws; anything unexpected counts as clear. */
export async function checkIntent(query: string): Promise<Clarify | null> {
  const q = query.trim();
  if (!aiOn || q.split(/\s+/).length > 7) return null;
  if (env.fakeAi) {
    if (/\bmercury\b/i.test(q)) return { question: 'Which Mercury?', options: [{ label: 'The planet', query: 'Teach me about the planet Mercury' }, { label: 'The element', query: 'Teach me about mercury, the element' }, { label: 'The Roman god', query: 'Teach me about Mercury, the Roman god' }] };
    return null;
  }
  try {
    const text = await Promise.race([
      quickText({ model: env.quickModel, system: SYSTEM, content: `Request: ${q}`, maxTokens: 400, effort: 'low', kind: 'intent', helper: true }),
      new Promise<string>((res) => setTimeout(() => res(''), 3500)),
    ]);
    const j = parseJsonLine(text.replace(/^[^{]*/, '').replace(/[^}]*$/, ''));
    if (!j || j.clear !== false) return null;
    const options = (Array.isArray(j.options) ? j.options : [])
      .map((o: { label?: unknown; query?: unknown }) => ({ label: String(o?.label ?? '').slice(0, 40), query: String(o?.query ?? '').slice(0, 300) }))
      .filter((o: { label: string; query: string }) => o.label && o.query.length >= 3)
      .slice(0, 4);
    if (options.length < 2) return null;
    return { question: String(j.question || 'Which one do you mean?').slice(0, 120), options };
  } catch (e) {
    console.error('[chalk] intent', e);
    return null;
  }
}
