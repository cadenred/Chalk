'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './Icon';
import { LogoTile } from './Logo';
import { useBack } from '@/lib/client/back';

/** Website-style header for the support centre: back button, the bare mark and "Creide Support". No menu. */
export function HelpHeader() {
  const path = usePathname();
  const back = useBack('/');
  const root = path === '/help';
  return (
    <header className="hhead">
      <div className="hhead-in">
        <button className="round" aria-label="Back" onClick={root ? () => (location.href = '/') : back}><Icon name="back" /></button>
        <Link href="/help" className="hbrand" aria-label="Creide Support home">
          <LogoTile size={26} />
          <span className="mark">creide</span>
          <span className="hsup">Support</span>
        </Link>
      </div>
    </header>
  );
}
