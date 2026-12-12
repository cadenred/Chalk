import { safeLink } from './imagehosts';
/* Image credit text, shared by the server (new lessons) and the board (older lessons). */
import type { ImageEl, ImageSource } from './types';

const UNKNOWN = /^(anonymous|unknown|unknown author|author unknown|unknown artist|not known|n\/a|-)$/i;

/** Tidy an artist field: drop "Unknown author"-style values and duplicate names, keep it short. */
export function cleanArtist(a: string): string | undefined {
  const t = a.replace(/\s+/g, ' ').trim();
  if (!t) return undefined;
  // "Anonymous Unknown author", "AnonymousUnknown author", "Unknown authorUnknown author" ...
  const squashed = t.replace(/([a-z])([A-Z])/g, '$1 $2');
  if (/^(anonymous|unknown( author| artist)?|author unknown)(\s+(anonymous|unknown( author| artist)?|author unknown))*$/i.test(squashed)) return undefined;
  if (UNKNOWN.test(squashed)) return undefined;
  return squashed.length > 48 ? squashed.slice(0, 46).trimEnd() + '…' : squashed;
}

/** "Unknown artist · Public domain · Wikimedia Commons" */
export function creditLine(s: ImageSource): string {
  return [s.artist || 'Unknown artist', s.license, s.site].filter(Boolean).join(' · ');
}

/** Source details for any image, including lessons saved before `source` existed. */
export function imageSource(e: ImageEl): ImageSource {
  if (e.source) return { ...e.source, url: safeLink(e.source.url) };
  const parts = (e.credit || '').split(/,\s*|\s·\s/).map((x) => x.trim()).filter(Boolean);
  const site = parts.find((p) => /wikimedia|openverse/i.test(p))?.replace(/^via\s+/i, '') || (e.sourceUrl?.includes('wikimedia') ? 'Wikimedia Commons' : 'the web');
  const license = parts.find((p) => /public domain|^cc|licen|gfdl|pd/i.test(p));
  const artist = cleanArtist(parts.find((p) => p !== site && p !== license && !/wikimedia|openverse/i.test(p)) || '');
  let title: string | undefined;
  try { title = e.sourceUrl ? decodeURIComponent(e.sourceUrl.split('/').pop() || '').replace(/^File:/i, '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ') : undefined; } catch { /* ignore */ }
  return { title, artist, license, site, url: safeLink(e.sourceUrl) };
}
