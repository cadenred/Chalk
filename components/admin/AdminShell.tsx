'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';

const NAV: [string, string][] = [
  ['/admin', 'Overview'], ['/admin/users', 'Users'], ['/admin/library', 'Library'], ['/admin/feedback', 'Feedback'],
  ['/admin/costs', 'Money'], ['/admin/messages', 'Messages'], ['/admin/previews', 'Previews'], ['/admin/sweep', 'Sweep'],
];

/** Every Admin page: the + menu, the section links, and an owners-only gate. The APIs check the owner too. */
export function AdminShell({ children, title }: { children: ReactNode; title?: string }) {
  const { me } = useApp();
  const path = usePathname();
  const cur = NAV.filter(([h]) => (h === '/admin' ? path === '/admin' : path.startsWith(h))).pop()?.[0];
  return (
    <main className="screen page wide adm" aria-label="Admin">
      <Menu />
      <div className="bar"><b>{title || 'Admin'}</b></div>
      {!me ? null : !me.unlimited ? <p className="muted adm-pad">Owners only.</p> : (
        <>
          <nav className="adm-nav" aria-label="Admin sections">
            {NAV.map(([h, label]) => (
              <Link key={h} href={h} className={cur === h ? 'sel' : ''} aria-current={cur === h ? 'page' : undefined} replace>{label}</Link>
            ))}
          </nav>
          {children}
        </>
      )}
    </main>
  );
}

const WORDS: [string, string][] = [
  ['/admin/users', 'Finding people'], ['/admin/library', 'Opening the library'], ['/admin/feedback', 'Reading what people said'],
  ['/admin/costs', 'Counting the money'], ['/admin/messages', 'Opening messages'], ['/admin/previews', 'Setting up previews'], ['/admin', 'Gathering the numbers'],
];

/** The same three-dot bubble the lessons use, with words that fit the Admin page being opened. */
export function Loading({ words }: { words?: string }) {
  const path = usePathname();
  const w = words || WORDS.find(([h]) => path.startsWith(h))?.[1] || 'One moment';
  return (
    <div className="think admload" role="status" aria-live="polite">
      <div className="bub"><i /><i /><i /></div>
      <div className="ln">{w}</div>
    </div>
  );
}
