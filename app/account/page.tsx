'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from '@/components/Icon';
import { daysLeft } from '@/lib/plans';
import { Menu } from '@/components/Menu';
import { openHelp } from '@/components/Help';
import { openInstall, useInstall } from '@/components/Install';
import { useApp } from '@/lib/client/app';

const THEMES = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

/** System / Light / Dark, saved on this device. */
function ThemePicker() {
  const [t, setT] = useState('system');
  useEffect(() => { setT(localStorage.getItem('chalk_theme') || 'system'); }, []);
  const pick = (id: string) => {
    setT(id);
    if (id === 'system') localStorage.removeItem('chalk_theme'); else localStorage.setItem('chalk_theme', id);
    window.dispatchEvent(new Event('chalk:theme'));
  };
  return (
    <div className="themeseg" role="radiogroup" aria-label="Theme">
      {THEMES.map((x) => <button key={x.id} role="radio" aria-checked={t === x.id} className={t === x.id ? 'sel' : ''} onClick={() => pick(x.id)}>{x.label}</button>)}
    </div>
  );
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export default function Account() {
  const { config, me, supabase, refreshMe, toast } = useApp();
  const { can: canInstall } = useInstall();
  const router = useRouter();
  const local = me?.local || config?.mode === 'local';
  const signedIn = !local && !!me?.signedIn;

  async function signOut() {
    await supabase()?.auth.signOut();
    await refreshMe();
    toast('Signed out');
    router.push('/');
  }

  // What the user has right now, in one line.
  let plan = '';
  if (signedIn && me) {
    if (me.unlimited) plan = 'Unlimited';
    else if (me.pass) plan = `${me.pass.name} · ${plural(daysLeft(me.pass.until), 'day')} left`;
    else {
      const n = (me.freeLessons ?? 0) + (me.credits ?? 0);
      plan = n ? `${plural(n, 'lesson')} left` : 'No lessons left';
    }
  }

  // Quiet setup hint, only when admin can't work on this server at all.
  const hint = me?.adminOff === 'local'
    ? 'Local mode: SUPABASE_SECRET_KEY isn’t set, so sign-in and Admin are off on this server.'
    : me?.adminOff === 'no_owners'
      ? 'Admin is off: OWNER_EMAILS isn’t set on this server.'
      : '';

  return (
    <main className="screen page" aria-label="Account">
      <Menu />
      <div className="bar"><b>Account</b></div>

      <div className="acct">
        <div className="who">
          {me?.avatar
            // eslint-disable-next-line @next/next/no-img-element
            ? <img className="av" src={me.avatar} alt="" referrerPolicy="no-referrer" />
            : <span className="av ic"><Icon name="user" /></span>}
          <div>
            <b>{local ? 'This device' : signedIn ? (me?.name || 'Your account') : 'Not signed in'}</b>
            <span>{local ? 'No accounts in local mode' : signedIn ? (me?.email || me?.phone || '') : 'Continue with Google to start'}</span>
          </div>
        </div>
        {signedIn && (
          <Link className="planrow" href="/credits">
            <span><small>Your plan</small>{plan}</span>
            <em>Plans</em>
          </Link>
        )}
        {!local && me && !me.signedIn && <Link className="btn pri" style={{ width: '100%', marginTop: 18 }} href="/login?next=/account">Sign in</Link>}
      </div>

      <ul className="rows">
        <li className="themerow"><span>Theme</span><ThemePicker /></li>
        {canInstall && <li><button onClick={openInstall}><span className="ic"><Icon name="install" /></span>Install Chalk</button></li>}
        <li><button onClick={openHelp}><span className="ic"><Icon name="help" /></span>Help</button></li>
        {signedIn && me?.unlimited && <li><Link href="/admin"><span className="ic"><Icon name="user" /></span>Admin</Link></li>}
        {signedIn && <li><button onClick={signOut}><span className="ic"><Icon name="back" /></span>Sign out</button></li>}
      </ul>

      {hint && <p className="acct-hint">{hint}</p>}
    </main>
  );
}
