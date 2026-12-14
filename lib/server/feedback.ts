import { clientIds, hashId, type SessionUser } from '@/lib/server/supabase';

/** A stable, scrambled id for whoever is watching: signed in (guest or not) by account, otherwise by device. */
export function viewerOf(req: Request, user: SessionUser | null): string {
  if (user) return 'u:' + hashId(user.id);
  const { device, ip } = clientIds(req);
  return device ? 'd:' + device : ip ? 'n:' + ip : '';
}

export const LESSON_ID = /^[A-Za-z0-9_-]{1,80}$/;
export const RATE_REASONS = ['Wrong info', 'Drawings unclear', 'Too slow', 'Too hard', 'Too basic'] as const;
export const REPORT_REASONS = ['Wrong info', 'Drawing broken', 'Sound or captions', 'Stuck or won’t load', 'Inappropriate', 'Something else'] as const;
