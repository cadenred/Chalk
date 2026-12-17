'use client';
import { Icon } from './Icon';
import { useBack } from '@/lib/client/back';

/** Same header as Library, Admin and the rest: a back button and the title. No menu. */
export function HelpHeader() {
  const back = useBack('/');
  return (
    <>
      <button className="round fab" aria-label="Back" onClick={back}><Icon name="back" /></button>
      <div className="bar"><b>Support</b></div>
    </>
  );
}
