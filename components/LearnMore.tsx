'use client';
import Link from 'next/link';
import { Icon } from './Icon';

/** The small "i" (or a "Learn more" link) that opens a Creide support article, instead of explaining at length on the screen. */
export function LearnMore({ to, text, label }: { to: string; text?: string; label?: string }) {
  const href = `/help/${to}`;
  if (text) return <Link className="learn-text" href={href}>{text}</Link>;
  return (
    <Link className="learn" href={href} aria-label={label || 'Learn more'}>
      <Icon name="info" />
    </Link>
  );
}
