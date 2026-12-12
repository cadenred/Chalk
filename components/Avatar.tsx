'use client';
import { useState } from 'react';
import { avatarSrc } from '@/lib/avatar';

/** Profile photo, or the first letter of their name if there's no photo or it fails to load. */
export function Avatar({ url, name, className }: { url?: string | null; name?: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  const src = avatarSrc(url);
  const letter = (name || '?').trim()[0]?.toUpperCase() || '?';
  // eslint-disable-next-line @next/next/no-img-element
  if (src && !broken) return <img className={className} src={src} alt="" onError={() => setBroken(true)} />;
  return <span className={className} aria-hidden="true">{letter}</span>;
}
