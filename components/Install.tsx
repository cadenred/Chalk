'use client';
import { useCallback, useEffect, useState } from 'react';
import { Icon } from './Icon';

interface Bip extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
type W = Window & { __chalkBip?: Bip | null };

const SEEN = 'chalk_install_seen';

function isStandalone() {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}
function isIos() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

/** Whether Creide can be installed here, and how. */
export function useInstall() {
  const [bip, setBip] = useState<Bip | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setIos(isIos());
    setInstalled(isStandalone());
    setBip((window as W).__chalkBip ?? null);
    const got = () => setBip((window as W).__chalkBip ?? null);
    const done = () => { (window as W).__chalkBip = null; setBip(null); setInstalled(true); };
    window.addEventListener('chalk:bip', got);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('chalk:bip', got); window.removeEventListener('appinstalled', done); };
  }, []);
  const install = useCallback(async () => {
    if (!bip) return false;
    await bip.prompt();
    const { outcome } = await bip.userChoice;
    (window as W).__chalkBip = null;
    setBip(null);
    return outcome === 'accepted';
  }, [bip]);
  const can = !installed && (!!bip || ios);
  return { can, ios: ios && !bip, install };
}

/** Open the install sheet from anywhere (menu, account). */
export function openInstall() { window.dispatchEvent(new Event('chalk:install')); }
/** Called when the welcome sheet closes: offer install once. */
export function offerInstall() {
  try { if (localStorage.getItem(SEEN)) return; } catch { return; }
  window.dispatchEvent(new CustomEvent('chalk:install', { detail: 'offer' }));
}

export function InstallSheet() {
  const { can, ios, install } = useInstall();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const h = () => setOpen(true);
    window.addEventListener('chalk:install', h);
    return () => window.removeEventListener('chalk:install', h);
  }, []);
  if (!open || !can) return null;
  const close = () => { try { localStorage.setItem(SEEN, '1'); } catch {} setOpen(false); };
  return (
    <>
      <div className="scrim" onClick={close} />
      <div className="sheet" role="dialog" aria-label="Install Creide">
        <div className="grab" />
        <h3 className="hand">Install Creide</h3>
        {ios ? (
          <>
            <p className="muted">Put Creide on your home screen so it opens like an app.</p>
            <ol className="iosteps">
              <li><span className="ic"><Icon name="share" /></span>Tap Share in the browser bar</li>
              <li><span className="ic"><Icon name="plus" /></span>Choose Add to Home Screen</li>
            </ol>
            <div className="row"><button className="btn pri" onClick={close}>Got it</button></div>
          </>
        ) : (
          <>
            <p className="muted">Open Creide from your home screen or desktop, full screen, like any other app.</p>
            <div className="row">
              <button className="btn" onClick={close}>Not now</button>
              <button className="btn pri" onClick={async () => { await install(); close(); }}>Install</button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
