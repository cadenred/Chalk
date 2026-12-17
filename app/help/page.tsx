'use client';
import Link from 'next/link';
import { useState } from 'react';
import { HELP } from '@/lib/help-articles';

export default function HelpCenter() {
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const list = HELP.filter((x) => !t || (x.title + ' ' + x.blurb + ' ' + x.intro).toLowerCase().includes(t));
  return (
    <main className="hmain" aria-label="Creide Support">
      <h1 className="hhero">How can we help?</h1>
      <label className="hsearch"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for answers" aria-label="Search support articles" /></label>
      <div className="hgrid">
        {list.map((x) => <Link key={x.slug} href={`/help/${x.slug}`}><b>{x.title}</b><span>{x.blurb}</span></Link>)}
        {!list.length && <p className="muted">Nothing matches that. Try another word, or email us below.</p>}
      </div>
    </main>
  );
}
