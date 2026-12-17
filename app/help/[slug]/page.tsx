'use client';
import Link from 'next/link';
import { notFound, useParams } from 'next/navigation';
import { Menu } from '@/components/Menu';
import { Icon } from '@/components/Icon';
import { useApp } from '@/lib/client/app';
import { useBack } from '@/lib/client/back';
import { HELP, fillHelp, helpBySlug } from '@/lib/help-articles';
import { CONTACT } from '@/components/LegalPage';

/** One Creide support article. Reached from the small "i" and "Learn more" links around the app. */
export default function Article() {
  const { slug } = useParams<{ slug: string }>();
  const { config } = useApp();
  const back = useBack('/help');
  const a = helpBySlug(slug);
  if (!a) notFound();
  const c = { free: config?.signupFree ?? 2, cap: config?.fairUseDay, asks: config?.asksPerLesson };
  const f = (t: string) => fillHelp(t, c);
  const more = HELP.filter((x) => x.slug !== a.slug && x.slug !== 'new-name').slice(0, 4);
  return (
    <main className="screen page" aria-label={a.title}>
      <Menu />
      <button className="round fab" aria-label="Back" onClick={back}><Icon name="back" /></button>
      <div className="bar"><b>Support</b></div>
      <article className="hart">
        <h1 className="hand">{a.title}</h1>
        <p className="lead">{f(a.intro)}</p>
        {a.sections.map((s, i) => (
          <section key={i}>
            {s.h && <h2 className="sec">{s.h}</h2>}
            {s.p?.map((x, j) => <p key={j}>{f(x)}</p>)}
            {s.list && <ul>{s.list.map((li) => <li key={li}>{f(li)}</li>)}</ul>}
          </section>
        ))}
        <h2 className="sec">More help</h2>
        <div className="hlist">
          {more.map((x) => <Link key={x.slug} href={`/help/${x.slug}`}><b>{x.title}</b><span>{x.blurb}</span></Link>)}
          <Link href="/help"><b>All articles</b></Link>
        </div>
        <p className="muted" style={{ fontSize: 14, marginTop: 26 }}>Still stuck? Email <a href={`mailto:${CONTACT}`} style={{ textDecoration: 'underline' }}>{CONTACT}</a>.</p>
      </article>
    </main>
  );
}
