import type { Metadata } from 'next';
import Link from 'next/link';
import { Menu } from '@/components/Menu';
import { HELP } from '@/lib/help-articles';

export const metadata: Metadata = { title: 'Support · Creide' };

export default function HelpCenter() {
  return (
    <main className="screen page" aria-label="Support">
      <Menu />
      <div className="bar"><b>Support</b></div>
      <article className="hart">
        <h1 className="hand">How can we help?</h1>
        <div className="hlist">
          {HELP.map((x) => <Link key={x.slug} href={`/help/${x.slug}`}><b>{x.title}</b><span>{x.blurb}</span></Link>)}
        </div>
      </article>
    </main>
  );
}
