import 'server-only';
/* Who gets the backup AI when the main one is out of quota or down: pass holders, Starter buyers and the owner. */
import { backupOn, env, mode } from './env';
import { lessonOnBackup } from './ai';
import { admin } from './supabase';
import { als } from './usage-scope';
import { guestBudgetLeft } from './guest-budget';

export async function hasPriority(userId: string | null | undefined, owner?: boolean, charge?: string | null) {
  if (mode !== 'full' || owner) return true;
  if (charge === 'pass' || charge === 'credit') return true;
  if (!userId) return false;
  const { data } = await admin().from('profiles').select('pass_until').eq('id', userId).maybeSingle();
  return !!data?.pass_until && new Date(data.pass_until).getTime() > Date.now();
}

/**
 * Marks the current request as priority (when it is), keeps a lesson that already switched on the backup AI,
 * and applies the owner's testing switch. Guests get the backup while today's guest budget lasts.
 */
export async function applyPriority(opts: { userId?: string | null; owner?: boolean; charge?: string | null; lessonId?: string; guest?: boolean; first?: boolean; aiMode?: 'auto' | 'gemini' | 'claude' }) {
  const s = als.getStore();
  if (!s) return;
  if (opts.owner && opts.aiMode && opts.aiMode !== 'auto') s.force = opts.aiMode;
  if (opts.guest) s.guest = true;
  // Guests, and everyone's first ever lesson, go straight to the backup AI so the first try always works
  // (and doesn't use the main AI's free allowance), while today's budget for this lasts.
  const first = opts.first ?? (opts.lessonId && mode === 'full' ? await isFirstLesson(opts.lessonId) : false);
  const passHolder = !opts.guest && !opts.owner && (await hasPriority(opts.userId, false, opts.charge).catch(() => false));
  if ((opts.guest || (first && !passHolder)) && !s.force && env.anthropicKey && !env.fakeAi && (await guestBudgetLeft().catch(() => false))) {
    s.force = 'claude';
    s.budget = true;
    s.priority = true;
    return;
  }
  if (!backupOn) return;
  s.priority = opts.guest ? false : await hasPriority(opts.userId, opts.owner, opts.charge).catch(() => false);
  // Pass holders always get Claude (the owner keeps the Admin switch / Auto behaviour).
  if (s.priority && !opts.owner && !opts.guest && !s.force && env.anthropicKey && !env.fakeAi) s.claudeFirst = true;
  if (s.priority && opts.lessonId) s.backup = lessonOnBackup(opts.lessonId) || (await usedBackup(opts.lessonId));
}

async function isFirstLesson(lessonId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(lessonId)) return false;
  const { data } = await admin().from('lessons').select('ai_first').eq('id', lessonId).maybeSingle();
  return !!data?.ai_first;
}

/** True when an earlier step of this lesson was written by the backup AI (on any server instance). */
async function usedBackup(lessonId: string) {
  if (mode !== 'full') return false;
  const { data } = await admin().from('usage_log').select('id').eq('lesson_id', lessonId).eq('kind', 'lesson').eq('provider', 'claude').limit(1);
  return !!data?.length;
}

/** What a learner sees when the AI is busy. Free learners hear that pass holders keep going (only true when a backup is set up). */
export function busyLine(priority: boolean | undefined, guest?: boolean) {
  if (guest) return { message: 'Creide is very busy right now. Sign in to keep going, or watch a lesson from the library.', code: 'busy_guest' };
  if (backupOn && !priority) return { message: 'Creide is busy right now. Pass holders get priority, so their lessons keep going.', code: 'busy_upgrade' };
  return { message: 'Creide is very busy right now. Please try again in a little while.', code: 'busy' };
}
