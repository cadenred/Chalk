import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';

export interface UsageScope {
  kind: string; lessonId?: string | null; userId?: string | null;
  /** Pass holder or owner: may use the backup AI when the main one is busy. */
  priority?: boolean;
  /** Pass holder: Claude first, the main AI only if Claude fails. */
  claudeFirst?: boolean;
  /** This lesson (or request) has switched to the backup AI. */
  backup?: boolean;
  /** A guest's request: backup-AI spend counts toward the daily guest budget. */
  guest?: boolean;
  /** Spend on the backup AI counts toward today's budget for guests and first lessons. */
  budget?: boolean;
  /** Owner's testing switch: always this AI, no switching. */
  force?: 'gemini' | 'claude';
  /** Admin test sweep: no speech is made. */
  skipVoice?: boolean;
}
export const als = new AsyncLocalStorage<UsageScope>();

/** Run `fn` with AI/voice usage attributed to this lesson and kind (covers streams started inside it). */
export function usageScope<T>(scope: UsageScope, fn: () => T): T {
  return als.run(scope, fn);
}

/** Called when the signed-in user is known, so usage rows carry it. */
export function setUsageUser(id: string) {
  const s = als.getStore();
  if (s && !s.userId) s.userId = id;
}
