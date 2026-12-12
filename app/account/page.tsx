'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { useApp } from '@/lib/client/app';

const maskEmail = (e: string) => { const [u, d] = e.split('@'); return `${u.slice(0, 2)}•••@${d}`; };
const mask = (p?: string | null) => {
  if (!p) return '';
  const d = p.replace(/\D/g, '');
  return d.length > 6 ? `+${d.slice(0, 3)} ${d.slice(3, 5)} ••• ${d.slice(-4)}` : p;
};

export default function Account() {
  const { config, me, supabase, refreshMe, toast } = useApp();
  const router = useRouter();
  const local = me?.local || config?.mode === 'local';
  const packs = config?.packs || [];
  async function signOut() {
    await supabase()?.auth.signOut();
    await refreshMe();
    toast('Signed out');
    router.push('/');
  }
  return (
    <main className="screen page" aria-label="Account">
      <Menu />
      <div className="bar"><b>Account</b></div>
      <div className="acct">
        <div className="who">
          <span className="av ic"><Icon name="user" /></span>
          <div>
            <b>{local ? 'This device' : me?.signedIn ? (me.email ? 'Google account' : 'Your phone') : 'Not signed in'}</b>
            <span>{local ? 'Local mode: no accounts or payments' : me?.signedIn ? (me.email ? maskEmail(me.email) : mask(me.phone ?? null)) : 'Continue with Google to start'}</span>
          </div>
        </div>
        {!local && me?.signedIn && me.unlimited && <p className="muted" style={{ margin: '14px 4px 0' }}>Unlimited lessons and questions.</p>}
        {!local && me?.signedIn && !me.unlimited && (
          <div className="nums">
            <div><b>{me.freeLessons ?? 0}</b><span>free lessons</span></div>
            <div><b>{me.credits ?? 0}</b><span>credits</span></div>
          </div>
        )}
        {!local && (me?.signedIn
          ? (me.unlimited ? <Link className="btn pri" style={{ width: '100%', marginTop: 18 }} href="/costs">Costs</Link> : <Link className="btn pri" style={{ width: '100%' }} href="/credits">Buy credits</Link>)
          : <Link className="btn pri" style={{ width: '100%', marginTop: 18 }} href="/login?next=/account">Sign in</Link>)}
      </div>
      <h2 className="sec">How credits work</h2>
      <ul className="rules">
        <li><span>Library lessons</span><span>Free</span></li>
        <li><span>The demo lesson</span><span>Free</span></li>
        <li><span>Your first lessons</span><span>{me?.signedIn ? 'Free on sign-up' : `${me?.freeLessons ?? 2} free`}</span></li>
        <li><span>New lesson you ask for</span><span>1 credit</span></li>
        <li><span>Questions during a lesson</span><span>Up to 10 included</span></li>
        <li><span>Packs</span><span>{packs.length ? packs.map((p) => `${p.credits} for GH₵ ${p.ghs}`).join(' · ') : 'One-time'}</span></li>
        <li><span>Subscriptions</span><span>None. Credits don&rsquo;t expire</span></li>
      </ul>
      <h2 className="sec">Settings</h2>
      <ul className="rules">
        <li><span>Narration voice</span><span>{config?.tts ? 'English (UK)' : 'Device voice'}</span></li>
        <li><span>Captions</span><span>On</span></li>
      </ul>
      {!local && me?.signedIn && <button className="btn" style={{ margin: '22px 6px 40px', alignSelf: 'flex-start' }} onClick={signOut}>Sign out</button>}
    </main>
  );
}
