import 'server-only';
/* Optional: meaning-based library search with Gemini embeddings (768 dims).
 * Without GEMINI_API_KEY, search uses Postgres full text + title similarity only. */
import { env } from './env';

export async function embed(text: string, task: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'): Promise<number[] | null> {
  if (!env.geminiKey || !text.trim()) return null;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': env.geminiKey },
      body: JSON.stringify({ content: { parts: [{ text: text.slice(0, 2000) }] }, taskType: task, outputDimensionality: 768 }),
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { embedding?: { values?: number[] } };
    const v = j.embedding?.values;
    if (!v?.length) return null;
    const n = Math.hypot(...v) || 1; // normalise (smaller output sizes are not pre-normalised)
    return v.map((x) => x / n);
  } catch {
    return null;
  }
}
