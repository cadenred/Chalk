'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '@/lib/client/app';
import { Icon } from './Icon';
import { openHelp } from './Help';
import { openInstall, useInstall } from './Install';

/** The floating + menu, pinned to the top-left. */
export function Menu() {
  const [open, setOpen] = useState(false);
  const { resume } = useApp();
  const { can: canInstall } = useInstall();
  const router = useRouter();
  const path = usePathname();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('pointerdown', h); document.removeEventListener('keydown', k); };
  }, [open]);
  useEffect(() => setOpen(false), [path]);
  return (
    <div ref={ref}>
      <nav className={'menu' + (open ? '' : ' off')} aria-label="Menu" aria-hidden={!open}>
        <button tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); if (path === '/') document.getElementById('q')?.focus(); else router.push('/?new=1'); }}>
          <span className="ic"><Icon name="lesson" /></span>New lesson
        </button>
        <Link tabIndex={open ? 0 : -1} href="/library"><span className="ic"><Icon name="book" /></span>Library</Link>
        <Link tabIndex={open ? 0 : -1} href="/lessons"><span className="ic"><Icon name="list" /></span>My lessons</Link>
        <Link tabIndex={open ? 0 : -1} href="/credits"><span className="ic"><Icon name="coin" /></span>Plans</Link>
        <Link tabIndex={open ? 0 : -1} href={resume ? `/l/${resume.id}?step=${resume.step}` : '#'} aria-disabled={!resume}>
          <span className="ic"><Icon name="resume" /></span>Resume{resume ? <em>Step {resume.step + 1}</em> : null}
        </Link>
        <Link tabIndex={open ? 0 : -1} href="/account"><span className="ic"><Icon name="user" /></span>Account</Link>
        <button tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); openHelp(); }}><span className="ic"><Icon name="help" /></span>Help</button>
        {canInstall ? <button tabIndex={open ? 0 : -1} onClick={() => { setOpen(false); openInstall(); }}><span className="ic"><Icon name="install" /></span>Install Chalk</button> : null}
      </nav>
      <button className="round silver fab" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={open ? 'close' : 'plus'} />
      </button>
    </div>
  );
}
