import { json, fail } from '@/lib/server/http';
import { requireOwner } from '@/lib/server/owner';
import { admin } from '@/lib/server/supabase';
import { backupModel, env, provider } from '@/lib/server/env';

export const dynamic = 'force-dynamic';

/** Owner testing switch: which AI writes the owner's own lessons, questions, Explain and Simpler. Nobody else is affected. */
export async function GET() {
  const u = await requireOwner();
  if (u instanceof Response) return u;
  return json({ mode: u.aiMode ?? 'auto', gemini: !!env.geminiKey, claude: !!env.anthropicKey, main: provider, backup: backupModel });
}

export async function POST(req: Request) {
  const u = await requireOwner();
  if (u instanceof Response) return u;
  const b = (await req.json().catch(() => null)) as { mode?: string } | null;
  const mode = b?.mode;
  if (mode !== 'auto' && mode !== 'gemini' && mode !== 'claude') return fail(400, 'Pick auto, gemini or claude.');
  if (mode === 'claude' && !env.anthropicKey) return fail(400, 'Set ANTHROPIC_API_KEY in Vercel first.');
  if (mode === 'gemini' && !env.geminiKey) return fail(400, 'Set GEMINI_API_KEY in Vercel first.');
  // app_metadata is only writable with the secret key, so this can't be set from the browser.
  const { data } = await admin().auth.admin.getUserById(u.id);
  const am = { ...(data.user?.app_metadata || {}), ai_mode: mode };
  const { error } = await admin().auth.admin.updateUserById(u.id, { app_metadata: am });
  if (error) return fail(500, error.message);
  return json({ mode });
}
