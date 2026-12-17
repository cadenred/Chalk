import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { HelpHeader } from '@/components/HelpHeader';

export const metadata: Metadata = { title: 'Creide Support' };

export default function HelpLayout({ children }: { children: ReactNode }) {
  return (
    <div className="hsite page">
      <HelpHeader />
      {children}
      <footer className="hfoot">
        <span>Creide</span>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/refunds">Refunds</a>
      </footer>
    </div>
  );
}
