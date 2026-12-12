/** Google profile photos load through our own /api/avatar (no hotlink blocks, no third-party CSP). */
export function avatarSrc(url?: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.googleusercontent.com')) return null;
    return '/api/avatar?u=' + encodeURIComponent(u.toString());
  } catch { return null; }
}
