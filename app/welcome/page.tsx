'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Onboarding } from '@/components/Onboarding';
import { useApp } from '@/lib/client/app';

/**
 * First sign-in lands here (the sign-in callback sends any account that hasn't finished
 * or skipped onboarding). Finishing or skipping marks the account as onboarded.
 */
export default function Welcome() {
  const { me, config } = useApp();
  const router = useRouter();
  const finished = useRef(false); // once they finish, the screen they chose (lesson, plans, Home) wins
  // What they typed in the search bar before signing in, ready on the last screen.
  const [initial, setInitial] = useState<string | null>(null);
  useEffect(() => {
    let q = new URLSearchParams(window.location.search).get('q') || '';
    try { q = q || sessionStorage.getItem('chalk_pending_q') || ''; sessionStorage.removeItem('chalk_pending_q'); } catch { /* ignore */ }
    setInitial(q.slice(0, 300));
  }, []);
  // Signed out, or already onboarded (and not previewing): nothing to do here.
  useEffect(() => {
    if (!me || !config || finished.current) return;
    const preview = new URLSearchParams(window.location.search).get('preview') === '1';
    if (preview || me.local) return;
    if (!me.signedIn) router.replace('/');
    else if (!me.onboard) router.replace('/');
  }, [me, config, router]);
  if (!me || !config || initial === null) return <main className="screen" aria-busy="true" />;
  return (
    <Onboarding
      me={me}
      config={config}
      initialQuery={initial}
      onDone={(started, navigated) => {
        finished.current = true;
        window.dispatchEvent(new CustomEvent('chalk:onboarded', { detail: { started, navigated } }));
        if (!navigated) router.replace('/');
      }}
    />
  );
}
