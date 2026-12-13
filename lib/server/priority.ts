import 'server-only';
/* Who gets the backup AI when the main one is out of quota or down: pass holders, Starter buyers and the owner. */
import { backupOn, mode } from './env';
import { lessonOnBackup } from './ai';
import { admin } from './supabase';
import { als } from './usage-scope';

export async function hasPriority(userId: string | null | undefined, owner?: boolean, charge?: string | null) {
  if (mode !== 'full' || owner) return true;
  if (charge === 'pass' || charge === 'credit') return true;
  if (!userId) return false;
  const { data } = await admin().from('profiles').select('pass_until').eq('id', userId).maybeSingle();
  return !!data?.pass_until && new Date(data.pass_until).getTime() > Date.now();
}

/** Marks the current request as priority (when it is), and keeps a lesson that already switched on the backup AI. */
export async function applyPriority(opts: { userId?: string | null; owner?: boolean; charge?: string | null; lessonId?: string }) {
  const s = als.getStore();
  if (!s || !backupOn) return;
  s.priority = await hasPriority(opts.userId, opts.owner, opts.charge).catch(() => false);
  if (s.priority && opts.lessonId) s.backup = lessonOnBackup(opts.lessonId) || (await usedBackup(opts.lessonId));
}

/** True when an earlier step of this lesson was written by the backup AI (on any server instance). */
async function usedBackup(lessonId: string) {
  if (mode !== 'full') return false;
  const { data } = await admin().from('usage_log').select('id').eq('lesson_id', lessonId).eq('kind', 'lesson').eq('provider', 'claude').limit(1);
  return !!data?.length;
}

/** What a learner sees when the AI is busy. Free learners hear that pass holders keep going (only true when a backup is set up). */
export function busyLine(priority: boolean | undefined) {
  if (backupOn && !priority) return { message: 'Chalk is busy right now. Pass holders get priority, so their lessons keep going.', code: 'busy_upgrade' };
  return { message: 'Chalk is very busy right now. Please try again in a little while.', code: 'busy' };
}
