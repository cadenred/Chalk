'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';

const NAV: [string, string][] = [
  ['/admin', 'Overview'], ['/admin/users', 'Users'], ['/admin/library', 'Library'], ['/admin/feedback', 'Feedback'],
  ['/admin/costs', 'Money'], ['/admin/messages', 'Messages'], ['/admin/previews', 'Previews'],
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

export function Loading() {
  return <p className="muted adm-pad">Loading <span className="dots"><i /><i /><i /></span></p>;
}
