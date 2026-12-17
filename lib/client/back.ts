'use client';
import { useRouter } from 'next/navigation';
import { useCallback } from 'react';

const KEY = 'chalk_nav_prev';

/** Called on every in-app page change (AppProvider): remembers that there's somewhere to go back to. */
export function noteNavigation(prev: string | null) {
  try { if (prev) sessionStorage.setItem(KEY, prev); } catch { /* ignore */ }
}

/**
 * Back to wherever they came from inside Creide. Opened straight from a link, a fresh tab
 * or the installed app (nothing to go back to)? Then Home.
 */
export function useBack(fallback = '/') {
  const router = useRouter();
  return useCallback(() => {
    let can = false;
    try { can = !!sessionStorage.getItem(KEY) && window.history.length > 1; } catch { /* ignore */ }
    if (can) router.back(); else router.push(fallback);
  }, [router, fallback]);
}
