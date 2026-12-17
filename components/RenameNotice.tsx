'use client';
import { useEffect, useState } from 'react';
import { LogoTile } from './Logo';
import { LearnMore } from './LearnMore';

const SEEN = 'creide_rename_seen';

/** One-time "Chalk is now Creide" for people who already used the app on this device. New visitors never see it. */
export function RenameNotice() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(SEEN)) return;
      if (localStorage.getItem('chalk_dev')) setOpen(true); // a device that has used the app before
      else localStorage.setItem(SEEN, '1');
    } catch { /* private mode: skip */ }
  }, []);
  if (!open) return null;
  const close = () => { try { localStorage.setItem(SEEN, '1'); } catch { /* ignore */ } setOpen(false); };
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-label="Chalk is now Creide">
        <div className="grab" />
        <LogoTile size={56} style={{ marginBottom: 12 }} />
        <h3 className="hand">Chalk is now Creide</h3>
        <p className="muted">Same app, new name and a new icon. Your account, lessons and passes are all still here. <LearnMore to="new-name" text="Learn more" /></p>
        <div className="row"><button className="btn pri" onClick={close}>Got it</button></div>
      </div>
    </>
  );
}
